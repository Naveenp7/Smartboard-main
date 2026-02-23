import { HandLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";

// Configuration for smoothing
const SMOOTHING_FACTOR = 0.5; // 0 = no smoothing, 1 = max latency (0.5 is balanced)
let prevX = 0;
let prevY = 0;

export const createHandLandmarker = async () => {
    const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.9/wasm"
    );

    return await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
            modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
            delegate: "GPU"
        },
        runningMode: "VIDEO",
        numHands: 2
    });
};

export const processLandmarks = (landmarks, canvasWidth, canvasHeight) => {
    if (!landmarks || landmarks.length === 0) return [];

    const processedHands = landmarks.map((hand) => {
        // 1. Get Coordinates of Key Points
        const indexTip = hand[8];
        const thumbTip = hand[4];
        const pinkyTip = hand[20];

        const cursorX = (1 - indexTip.x) * canvasWidth;
        const cursorY = indexTip.y * canvasHeight;

        // Note: Smoothing is complex for multi-hand without persistent ID tracking. 
        // For now, we skip internal smoothing here and rely on high FPS or external smoothing if needed.
        // Or we could smooth based on index? Let's keep it raw for responsiveness first.

        // 3. Gesture Detection
        const distWrite = Math.hypot(indexTip.x - thumbTip.x, indexTip.y - thumbTip.y);
        const distWidth = Math.hypot(indexTip.x - pinkyTip.x, indexTip.y - pinkyTip.y);

        let mode = "HOVER"; // Default
        const WRITE_THRESHOLD = 0.05;
        const ERASE_WIDTH_THRESHOLD = 0.06;

        if (distWidth < ERASE_WIDTH_THRESHOLD && distWrite < 0.1) {
            mode = "ERASE";
        } else if (distWrite < WRITE_THRESHOLD) {
            mode = "DRAW";
        }

        return {
            x: cursorX,
            y: cursorY,
            mode: mode
        };
    });

    return processedHands;
};
