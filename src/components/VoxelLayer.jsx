import React, { useRef, useState, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Box, OrbitControls, Grid } from '@react-three/drei';
import * as THREE from 'three';

// Shared config
const GRID_SIZE = 0.5;

const VoxelScene = ({ gestureState }) => {
    const cursorRef = useRef();
    const [cubes, setCubes] = useState([]);
    const lastPlaceTime = useRef(0);

    // Rotation State
    const groupRef = useRef();
    const lastRotationRef = useRef(0);
    const initialHandAngleRef = useRef(null);

    useFrame((state) => {
        if (!gestureState.current || !cursorRef.current) return;

        const { x, y, mode, canvasWidth, canvasHeight, isRotating, rotation: handAngle } = gestureState.current;

        // Rotation Logic
        if (isRotating && handAngle !== undefined && groupRef.current) {
            if (initialHandAngleRef.current === null) {
                initialHandAngleRef.current = handAngle - lastRotationRef.current;
            }
            // Delta rotation
            const targetRotation = handAngle - initialHandAngleRef.current;
            groupRef.current.rotation.y = targetRotation; // Rotate around Y axis
            lastRotationRef.current = targetRotation;
        } else {
            initialHandAngleRef.current = null;
        }

        // Normalize coordinates to 3D world space
        // Assuming default camera at z=5, viewing roughly 10x6 units
        if (canvasWidth && canvasHeight) {
            // Map screen pixels to normalized device coordinates (-1 to 1)
            const ndcX = (x / canvasWidth) * 2 - 1;
            const ndcY = -(y / canvasHeight) * 2 + 1;

            // Map to rough world units
            const visibleHeight = 2 * Math.tan((75 * Math.PI) / 360) * 5;
            const visibleWidth = visibleHeight * (canvasWidth / canvasHeight);

            const worldX = ndcX * (visibleWidth / 2);
            const worldY = ndcY * (visibleHeight / 2);

            // Snap cursor to grid
            const snapX = Math.round(worldX / GRID_SIZE) * GRID_SIZE;
            const snapY = Math.round(worldY / GRID_SIZE) * GRID_SIZE;

            cursorRef.current.position.set(snapX, snapY, 0);

            // Logic for placing blocks (Pinch = DRAW)
            // Only place if NOT rotating
            const now = Date.now();
            if (mode === "DRAW" && !isRotating && now - lastPlaceTime.current > 200) {
                const id = `${snapX},${snapY},0`;
                setCubes(prev => {
                    if (prev.find(c => c.id === id)) return prev;
                    return [...prev, { id, position: [snapX, snapY, 0], color: gestureState.current.color }];
                });
                lastPlaceTime.current = now;
            }

            // Logic for erasing (Fist = ERASE)
            if (mode === "ERASE") {
                const id = `${snapX},${snapY},0`;
                setCubes(prev => prev.filter(c => c.id !== id));
            }
        }
    });

    return (
        <>
            <ambientLight intensity={0.8} />
            <pointLight position={[10, 10, 10]} />

            {/* Rotatable Group for Voxels */}
            <group ref={groupRef}>
                {cubes.map(c => (
                    <Box key={c.id} position={c.position} args={[GRID_SIZE * 0.95, GRID_SIZE * 0.95, GRID_SIZE * 0.95]}>
                        <meshStandardMaterial color={c.color || 'cyan'} />
                    </Box>
                ))}
            </group>

            {/* Cursor (Stays separate to act as UI overlay) */}
            <mesh ref={cursorRef}>
                <boxGeometry args={[GRID_SIZE, GRID_SIZE, GRID_SIZE]} />
                <meshStandardMaterial color="white" transparent opacity={0.5} wireframe />
            </mesh>

            {/* Helper Grid */}
            <Grid position={[0, -4, 0]} infiniteGrid fadeDistance={30} sectionColor="white" cellColor="gray" />
        </>
    );
};

const VoxelLayer = ({ gestureState }) => {
    return (
        <div className="absolute inset-0 z-20 pointer-events-none">
            <Canvas camera={{ position: [0, 0, 5], fov: 75 }}>
                <VoxelScene gestureState={gestureState} />
            </Canvas>
        </div>
    );
};

export default VoxelLayer;
