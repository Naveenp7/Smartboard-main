export const recognizeShape = (points) => {
    if (points.length < 10) return null;

    // 1. Bounding Box
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    points.forEach(p => {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
    });

    const width = maxX - minX;
    const height = maxY - minY;

    // 1.1 Minimal size check - Increased to avoid small text
    // Handwriting like "a" or "o" is usually small (< 50-60px), while intended shapes are larger.
    if (width < 60 || height < 60) return null;

    // 2. Closure Check
    const start = points[0];
    const end = points[points.length - 1];
    const distance = Math.hypot(start.x - end.x, start.y - end.y);
    const perimeterLength = points.reduce((acc, p, i) => {
        if (i === 0) return 0;
        return acc + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }, 0);

    // Stricter closure: Gap must be small (< 20% of perimeter). 
    // This filters out 'c', 'u', 'v' etc.
    if (distance > perimeterLength * 0.2) return null;

    // 3. Area Calculation (Shoelace Formula)
    let area = 0;
    for (let i = 0; i < points.length; i++) {
        const p1 = points[i];
        const p2 = points[(i + 1) % points.length];
        area += p1.x * p2.y - p2.x * p1.y;
    }
    area = Math.abs(area) / 2;

    const boundingBoxArea = width * height;
    const ratio = area / boundingBoxArea;

    // 4. Advanced Checks helpers
    const centerX = minX + width / 2;
    const centerY = minY + height / 2;

    // Check Radius Variance for Circles
    const isActuallyCircle = () => {
        const radius = Math.max(width, height) / 2;
        let error = 0;
        let maxDev = 0;
        points.forEach(p => {
            const d = Math.hypot(p.x - centerX, p.y - centerY);
            const dev = Math.abs(d - radius);
            error += dev;
            if (dev > maxDev) maxDev = dev;
        });
        const meanError = error / points.length;

        // A real hand-drawn circle has relatively consistent radius.
        // A letter 'a' or 'e' often has significant inward deviation or flatness.
        return meanError < radius * 0.25 && maxDev < radius * 0.45;
    };

    // Check bounds proximity for Rectangle
    const isActuallyRect = () => {
        let error = 0;
        points.forEach(p => {
            // Distance to nearest edge
            const dLeft = Math.abs(p.x - minX);
            const dRight = Math.abs(p.x - maxX);
            const dTop = Math.abs(p.y - minY);
            const dBottom = Math.abs(p.y - maxY);
            error += Math.min(dLeft, dRight, dTop, dBottom);
        });
        return (error / points.length) < (Math.min(width, height) * 0.25);
    };

    // 5. Classification
    if (ratio > 0.80) {
        // Rectangle
        if (isActuallyRect()) {
            return {
                type: 'RECTANGLE',
                x: minX,
                y: minY,
                width,
                height
            };
        }
    } else if (ratio > 0.55 && ratio < 0.85) { // Circle is Pi/4 ~= 0.785
        if (isActuallyCircle()) {
            return {
                type: 'CIRCLE',
                x: centerX,
                y: centerY,
                radius: Math.max(width, height) / 2
            };
        }
    }
    // Removed Triangle for now to reduce false positives further

    return null;
};
