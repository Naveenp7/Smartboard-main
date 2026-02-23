import React, { useRef, useEffect, useState, useImperativeHandle, forwardRef } from 'react';
import { createHandLandmarker, processLandmarks } from '../utils/gestureHandler';
import { recognizeShape } from '../utils/shapeRecognizer';
import { tidyMindMap } from '../utils/mindMapUtils';

const IDLE_TIMEOUT = 2000; // 2 seconds of no drawing -> Trigger Smart Check

const CanvasLayer = forwardRef(({ webcamRef, isPipActive, onSmartCheck, activeColor, pipCanvasRef, gestureState, activeTool, activeStamp, disableSmartCheck }, ref) => {
    const canvasRef = useRef(null);
    const uiCanvasRef = useRef(null); // New UI Canvas for cursor and transient effects
    const lastPoint = useRef(null); // Tracks primary hand
    const colorRef = useRef(activeColor); // Ref to track latest color in loop
    const activeToolRef = useRef(activeTool);
    const activeStampRef = useRef(activeStamp);
    const landmarkerRef = useRef(null);
    const requestRef = useRef(null);
    const idleTimerRef = useRef(null);

    // Magic Shape State
    const currentStrokeRef = useRef([]);
    const isDrawingRef = useRef(false);
    const isClickingRef = useRef(false); // Debounce for clicks

    // Infinite Canvas Refs
    const viewportRef = useRef({ x: 0, y: 0, scale: 1 });
    const lastMultiHandRef = useRef(null);
    const strokesRef = useRef([]);
    const laserTrailRef = useRef([]); // Stores {x, y, time}

    const [loading, setLoading] = useState(true);

    // Keep Refs in sync
    useEffect(() => {
        colorRef.current = activeColor;
    }, [activeColor]);

    useEffect(() => {
        activeToolRef.current = activeTool;
    }, [activeTool]);

    useEffect(() => {
        activeStampRef.current = activeStamp;
    }, [activeStamp]);

    useImperativeHandle(ref, () => ({
        clear: () => {
            strokesRef.current = []; // Clear retained strokes
            const canvas = canvasRef.current;
            if (canvas) {
                const ctx = canvas.getContext('2d');
                ctx.clearRect(0, 0, canvas.width, canvas.height); // Immediate visual clear
            }
        },
        getCanvas: () => canvasRef.current,
        tidy: () => {
            const sorted = tidyMindMap(strokesRef.current);
            strokesRef.current = sorted;
        }
    }));

    // Refs for props accessed in animation loop to avoid stale closures
    const disableSmartCheckRef = useRef(disableSmartCheck);
    const onSmartCheckRef = useRef(onSmartCheck);

    useEffect(() => {
        disableSmartCheckRef.current = disableSmartCheck;
    }, [disableSmartCheck]);

    useEffect(() => {
        onSmartCheckRef.current = onSmartCheck;
    }, [onSmartCheck]);

    useEffect(() => {
        const initVision = async () => {
            console.log("Initializing Hand Landmarker...");
            landmarkerRef.current = await createHandLandmarker();
            setLoading(false);
            startLoop();
        };

        initVision();

        return () => {
            cancelAnimationFrame(requestRef.current);
            if (landmarkerRef.current) landmarkerRef.current.close();
            if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
        };
    }, []);

    // Screen (Pixels) -> World (Virtual Canvas)
    const toWorld = (sx, sy) => {
        return {
            x: (sx - viewportRef.current.x) / viewportRef.current.scale,
            y: (sy - viewportRef.current.y) / viewportRef.current.scale
        };
    };

    const startLoop = () => {
        const loop = () => {
            if (
                webcamRef.current &&
                webcamRef.current.video &&
                webcamRef.current.video.readyState === 4 &&
                landmarkerRef.current
            ) {
                const video = webcamRef.current.video;
                const canvas = canvasRef.current;

                if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
                    canvas.width = video.videoWidth;
                    canvas.height = video.videoHeight;
                    if (uiCanvasRef.current) {
                        uiCanvasRef.current.width = canvas.width;
                        uiCanvasRef.current.height = canvas.height;
                    }
                }

                const ctx = canvas.getContext('2d');
                const uiCtx = uiCanvasRef.current.getContext('2d');

                try {
                    // Clear UI Layer (Always Screen Space)
                    uiCtx.clearRect(0, 0, uiCanvasRef.current.width, uiCanvasRef.current.height);

                    const startTimeMs = performance.now();
                    const result = landmarkerRef.current.detectForVideo(video, startTimeMs);
                    const hands = processLandmarks(result.landmarks, canvas.width, canvas.height);

                    // --- INPUT HANDLING ---
                    // 1. Two-Hand Navigation (Zoom/Pan)
                    if (hands && hands.length === 2 && !isDrawingRef.current) {
                        const h1 = hands[0];
                        const h2 = hands[1];

                        // Current centroid and distance
                        const cx = (h1.x + h2.x) / 2;
                        const cy = (h1.y + h2.y) / 2;
                        const dist = Math.hypot(h1.x - h2.x, h1.y - h2.y);

                        if (lastMultiHandRef.current) {
                            const last = lastMultiHandRef.current;

                            // PAN: Move viewport by delta of centroid
                            const dx = cx - last.cx;
                            const dy = cy - last.cy;
                            viewportRef.current.x += dx;
                            viewportRef.current.y += dy;

                            // ZOOM: Scale around centroid
                            // DISABLED per user request (Zoom stability issues)
                            /*
                            const zoomFactor = dist / last.dist;
                            const newScale = viewportRef.current.scale * zoomFactor;

                            // Limit Zoom
                            if (newScale > 0.1 && newScale < 5) {
                                // Zoom towards mouse/centroid math:
                                // worldMouse = (screenMouse - tr.x) / tr.scale
                                // newTr.x = screenMouse - worldMouse * newScale
                                const worldCx = (cx - viewportRef.current.x) / viewportRef.current.scale;
                                const worldCy = (cy - viewportRef.current.y) / viewportRef.current.scale;

                                viewportRef.current.x = cx - worldCx * newScale;
                                viewportRef.current.y = cy - worldCy * newScale;
                                viewportRef.current.scale = newScale;
                            }
                            */
                        }

                        lastMultiHandRef.current = { cx, cy, dist };

                        // Visual Feedback for Nav Mode
                        uiCtx.beginPath();
                        uiCtx.moveTo(h1.x, h1.y);
                        uiCtx.lineTo(h2.x, h2.y);
                        uiCtx.strokeStyle = "rgba(0, 255, 255, 0.5)";
                        uiCtx.setLineDash([5, 5]);
                        uiCtx.stroke();
                        uiCtx.setLineDash([]);

                        drawCursor(uiCtx, h1.x, h1.y, 'NAV');
                        drawCursor(uiCtx, h2.x, h2.y, 'NAV');

                        lastPoint.current = null; // Break drawing lines if switching modes

                    } else if (hands && hands.length === 1) {
                        // 2. Single Hand Interaction (Draw/Click)
                        lastMultiHandRef.current = null; // Reset nav state

                        const primaryHand = hands[0];

                        // Clear Canvas for Redraw (Screen Space)
                        ctx.save();
                        ctx.setTransform(1, 0, 0, 1, 0, 0);
                        ctx.clearRect(0, 0, canvas.width, canvas.height);
                        ctx.restore();

                        // Apply Viewport Transform for World Drawing
                        ctx.save();
                        ctx.setTransform(viewportRef.current.scale, 0, 0, viewportRef.current.scale, viewportRef.current.x, viewportRef.current.y);

                        // Helper: Draw Smooth Stroke with Quadratic Curves
                        const drawSmoothStroke = (ctx, points, color, width) => {
                            if (!points || points.length === 0) return;

                            ctx.beginPath();
                            ctx.strokeStyle = color;
                            ctx.lineWidth = width;
                            ctx.lineCap = 'round';
                            ctx.lineJoin = 'round';

                            ctx.moveTo(points[0].x, points[0].y);

                            if (points.length < 3) {
                                for (let i = 1; i < points.length; i++) {
                                    ctx.lineTo(points[i].x, points[i].y);
                                }
                            } else {
                                let i;
                                for (i = 1; i < points.length - 2; i++) {
                                    const xc = (points[i].x + points[i + 1].x) / 2;
                                    const yc = (points[i].y + points[i + 1].y) / 2;
                                    ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
                                }
                                // Curve through the last two points
                                ctx.quadraticCurveTo(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
                            }
                            ctx.stroke();
                        };

                        // 1. Re-draw All Stored Strokes
                        strokesRef.current.forEach(item => {
                            if (item.type === 'stroke') {
                                drawSmoothStroke(ctx, item.points, item.color, item.width);
                            } else if (item.type === 'shape') {
                                ctx.beginPath();
                                ctx.strokeStyle = '#fbbf24';
                                ctx.lineWidth = 5;
                                if (item.shapeType === 'CIRCLE') ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
                                else if (item.shapeType === 'RECTANGLE') ctx.rect(item.x, item.y, item.width, item.height);
                                ctx.stroke();
                            } else if (item.type === 'stamp') {
                                ctx.font = `${item.size}px Arial`;
                                ctx.textAlign = "center";
                                ctx.textBaseline = "middle";
                                ctx.fillText(item.content, item.x, item.y);
                            }
                        });

                        // 2. Draw Active Stroke (if drawing)
                        if (isDrawingRef.current && currentStrokeRef.current.length > 0) {
                            if (activeToolRef.current === 'laser') {
                                // LASER POINTER LOGIC handled below to allow trail persistence
                            } else {
                                drawSmoothStroke(ctx, currentStrokeRef.current, colorRef.current, 5);
                            }
                        }

                        // 3. Render Laser Trail (Ephemeral)
                        const now = Date.now();
                        // Filter old points (> 1s)
                        laserTrailRef.current = laserTrailRef.current.filter(p => now - p.time < 1000);

                        if (laserTrailRef.current.length > 1) {
                            ctx.save();
                            ctx.shadowBlur = 20;
                            ctx.shadowColor = "red";
                            ctx.lineCap = "round";
                            ctx.lineJoin = "round";

                            // Draw fading trail segments
                            for (let i = 0; i < laserTrailRef.current.length - 1; i++) {
                                const p1 = laserTrailRef.current[i];
                                const p2 = laserTrailRef.current[i + 1];
                                const age = now - p1.time;
                                const alpha = Math.max(0, 1 - age / 1000); // Fade out

                                ctx.beginPath();
                                ctx.strokeStyle = `rgba(255, 0, 0, ${alpha})`;
                                ctx.lineWidth = 4 * (1 - age / 1500) + 2; // Shrink slightly
                                ctx.moveTo(p1.x, p1.y);
                                ctx.lineTo(p2.x, p2.y);
                                ctx.stroke();
                            }
                            ctx.restore();
                        }

                        ctx.restore(); // Restore to Screen Space for UI/Cursor

                        // Screen Space Cursor (for UI interaction)
                        drawCursor(uiCtx, primaryHand.x, primaryHand.y, primaryHand.mode);

                        // Smoothing
                        let targetX = primaryHand.x;
                        let targetY = primaryHand.y;
                        if (lastPoint.current) {
                            const smoothFactor = 0.5; // Lower = Smoother lines, Higher = Faster response
                            targetX = lastPoint.current.x + (primaryHand.x - lastPoint.current.x) * smoothFactor;
                            targetY = lastPoint.current.y + (primaryHand.y - lastPoint.current.y) * smoothFactor;
                        }

                        // Updated Gesture State (Screen Coords)
                        const gesture = { ...primaryHand, x: targetX, y: targetY };

                        // World Coords for Drawing
                        const worldP = toWorld(gesture.x, gesture.y);

                        if (gesture.mode === "DRAW") {
                            // UI Click Safety (Screen Space Logic)
                            const rect = canvas.getBoundingClientRect();
                            const scaleX = rect.width / canvas.width;
                            const scaleY = rect.height / canvas.height;
                            const scale = Math.max(scaleX, scaleY);
                            const offsetX = (rect.width - canvas.width * scale) / 2;
                            const offsetY = (rect.height - canvas.height * scale) / 2;
                            const screenClickX = rect.left + offsetX + (gesture.x * scale);
                            const screenClickY = rect.top + offsetY + (gesture.y * scale);
                            const element = document.elementFromPoint(screenClickX, screenClickY);

                            if (element && (element.tagName === 'BUTTON' || element.closest('button'))) {
                                const btn = element.tagName === 'BUTTON' ? element : element.closest('button');
                                btn.classList.add('ring-4', 'ring-white/50');
                                setTimeout(() => btn.classList.remove('ring-4', 'ring-white/50'), 200);
                                if (!lastPoint.current) { btn.click(); }
                                else if (!isClickingRef.current) {
                                    btn.click();
                                    isClickingRef.current = true;
                                    setTimeout(() => isClickingRef.current = false, 1000);
                                }
                                lastPoint.current = { x: gesture.x, y: gesture.y }; // Track but don't draw
                            } else if (!isClickingRef.current) {
                                if (lastPoint.current) {
                                    const tool = activeToolRef.current;
                                    if (tool === 'laser') {
                                        laserTrailRef.current.push({ x: worldP.x, y: worldP.y, time: Date.now() });
                                        isDrawingRef.current = true; // Keep "drawing" state to preventing other gestures
                                    } else if (tool === 'stamp') {
                                        // Place stamp ONLY on new pinch (debounce)
                                        if (!isDrawingRef.current) {
                                            const stampMap = {
                                                'star': '⭐', 'heart': '❤️', 'cloud': '☁️', 'check': '✅'
                                            };
                                            const content = stampMap[activeStampRef.current] || '⭐';
                                            strokesRef.current.push({
                                                type: 'stamp',
                                                content,
                                                x: worldP.x,
                                                y: worldP.y,
                                                size: 60 / viewportRef.current.scale // Scale invariant size
                                            });
                                            isDrawingRef.current = true; // Prevent continuous stamping
                                        }
                                    } else {
                                        currentStrokeRef.current.push(worldP);
                                        isDrawingRef.current = true;
                                    }
                                }
                            }
                            // Reset Smart Check
                            if (!disableSmartCheckRef.current) {
                                if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
                                idleTimerRef.current = setTimeout(() => {
                                    if (onSmartCheckRef.current) onSmartCheckRef.current(canvas);
                                }, IDLE_TIMEOUT);
                            }
                        } else {
                            // End of Stroke Logic
                            if (isDrawingRef.current && currentStrokeRef.current.length > 0) {
                                const shape = recognizeShape(currentStrokeRef.current);
                                if (shape) {
                                    strokesRef.current.push({
                                        type: 'shape',
                                        shapeType: shape.type,
                                        x: shape.x, y: shape.y,
                                        width: shape.width, height: shape.height,
                                        radius: shape.radius
                                    });
                                } else {
                                    strokesRef.current.push({
                                        type: 'stroke',
                                        points: [...currentStrokeRef.current],
                                        color: colorRef.current,
                                        width: 5
                                    });
                                }
                                currentStrokeRef.current = [];
                                isDrawingRef.current = false;
                            }

                            if (gesture.mode === "ERASE") {
                                // Eraser Logic (World Space Collision)
                                const r = 30 / viewportRef.current.scale;
                                strokesRef.current = strokesRef.current.filter(item => {
                                    if (item.type === 'stroke') {
                                        // Simple AABB or point check
                                        return !item.points.some(p => Math.hypot(p.x - worldP.x, p.y - worldP.y) < r);
                                    } else if (item.type === 'shape') {
                                        // Shape collision (simplified center check)
                                        return Math.hypot(item.x - worldP.x, item.y - worldP.y) > r + (item.radius || item.width / 2);
                                    } else if (item.type === 'stamp') {
                                        // Stamp collision
                                        return Math.hypot(item.x - worldP.x, item.y - worldP.y) > r + (item.size / 2);
                                    }
                                    return true;
                                });

                                // Draw Eraser Cursor (Visual only)
                                ctx.save();
                                ctx.setTransform(viewportRef.current.scale, 0, 0, viewportRef.current.scale, viewportRef.current.x, viewportRef.current.y);
                                ctx.fillStyle = "rgba(255,255,255,0.5)";
                                ctx.beginPath();
                                ctx.arc(worldP.x, worldP.y, r, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.restore();
                            }
                        }

                        lastPoint.current = { x: gesture.x, y: gesture.y }; // Keep tracking Screen Point for smoothing
                    } else {
                        // No hands
                        lastPoint.current = null;
                        lastMultiHandRef.current = null;
                        if (isDrawingRef.current) {
                            // End of Stroke Logic when hands disappear
                            if (currentStrokeRef.current.length > 0) {
                                const shape = recognizeShape(currentStrokeRef.current);
                                if (shape) {
                                    strokesRef.current.push({
                                        type: 'shape',
                                        shapeType: shape.type,
                                        x: shape.x, y: shape.y,
                                        width: shape.width, height: shape.height,
                                        radius: shape.radius
                                    });
                                } else {
                                    strokesRef.current.push({
                                        type: 'stroke',
                                        points: [...currentStrokeRef.current],
                                        color: colorRef.current,
                                        width: 5
                                    });
                                }
                            }
                            currentStrokeRef.current = [];
                            isDrawingRef.current = false;
                        }
                    }

                    // PIP Update (Optional: could track Viewport or Full Canvas)
                    if (pipCanvasRef && pipCanvasRef.current) {
                        const pipCtx = pipCanvasRef.current.getContext('2d');
                        const pCanvas = pipCanvasRef.current;
                        pipCtx.clearRect(0, 0, pCanvas.width, pCanvas.height);
                        pipCtx.drawImage(canvas, 0, 0, pCanvas.width, pCanvas.height);
                    }
                } catch (error) {
                    console.error("Canvas Loop Error:", error);
                }
            }
            requestRef.current = requestAnimationFrame(loop);
        };
        loop();
    };


    const drawCursor = (ctx, x, y, mode) => {
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, Math.PI * 2);

        if (mode === 'NAV') {
            ctx.fillStyle = "cyan";
            ctx.fill();
            return;
        }

        ctx.fillStyle = mode === "DRAW" ? colorRef.current : (mode === "ERASE" ? "rgba(255, 0, 0, 0.5)" : "rgba(255, 255, 255, 0.5)");
        ctx.fill();

        ctx.lineWidth = 2;
        ctx.strokeStyle = "white";
        ctx.stroke();

        if (mode === "HOVER") {
            ctx.beginPath();
            ctx.arc(x, y, 15, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(255,255,255,0.3)";
            ctx.stroke();
        }
    };

    return (
        <>
            <canvas
                ref={canvasRef}
                className="w-full h-full absolute inset-0 object-cover"
            />
            {/* UI Canvas for Cursor & Transient Effects */}
            <canvas
                ref={uiCanvasRef}
                className="w-full h-full absolute inset-0 object-cover pointer-events-none"
            />
            {loading && <div className="absolute top-1/2 left-1/2 text-white">Loading Model...</div>}
        </>
    );
});

export default CanvasLayer;
