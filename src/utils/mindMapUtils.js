
export const tidyMindMap = (strokes, width, height) => {
    // 1. Separate Nodes (Shapes) and Potential Edges (Strokes)
    const nodes = [];
    const edges = [];
    const otherStrokes = [];

    // Map original indices to track relationships
    strokes.forEach((s, i) => {
        if (s.type === 'shape') {
            nodes.push({ ...s, id: i, vx: 0, vy: 0 }); // Add physics velocity
        } else if (s.type === 'stroke') {
            // Check if this stroke connects two nodes
            const start = s.points[0];
            const end = s.points[s.points.length - 1];

            // Simple proximity check (e.g., 50px buffer)
            const startNode = nodes.find(n => isPointNearNode(start, n));
            const endNode = nodes.find(n => isPointNearNode(end, n));

            if (startNode && endNode && startNode !== endNode) {
                edges.push({ stroke: s, source: startNode, target: endNode });
            } else {
                otherStrokes.push(s);
            }
        } else {
            otherStrokes.push(s); // Stamps, etc.
        }
    });

    if (nodes.length < 2) return strokes; // Nothing to tidy

    // 2. Force-Directed Layout Simulation
    const iterations = 100;
    const k = 150; // Ideal distance
    const center = { x: 0, y: 0 }; // We'll center around 0,0 then shift back

    // Calculate initial center mass to preserve general location
    let avgX = 0, avgY = 0;
    nodes.forEach(n => { avgX += n.x; avgY += n.y; });
    avgX /= nodes.length;
    avgY /= nodes.length;

    for (let i = 0; i < iterations; i++) {
        // Repulsion (Coulomb's Law)
        nodes.forEach(n1 => {
            nodes.forEach(n2 => {
                if (n1 !== n2) {
                    const dx = n1.x - n2.x;
                    const dy = n1.y - n2.y;
                    const dist = Math.hypot(dx, dy) || 1;
                    const force = (k * k) / dist;
                    const angle = Math.atan2(dy, dx);
                    n1.vx += Math.cos(angle) * force * 0.05;
                    n1.vy += Math.sin(angle) * force * 0.05;
                }
            });
        });

        // Attraction (Hooke's Law)
        edges.forEach(e => {
            const dx = e.target.x - e.source.x;
            const dy = e.target.y - e.source.y;
            const dist = Math.hypot(dx, dy) || 1;
            const force = (dist * dist) / k;
            const angle = Math.atan2(dy, dx);

            e.source.vx += Math.cos(angle) * force * 0.05;
            e.source.vy += Math.sin(angle) * force * 0.05;
            e.target.vx -= Math.cos(angle) * force * 0.05;
            e.target.vy -= Math.sin(angle) * force * 0.05;
        });

        // Apply Velocity
        nodes.forEach(n => {
            n.x += n.vx;
            n.y += n.vy;
            n.vx *= 0.5; // Damping
            n.vy *= 0.5;
        });
    }

    // 3. Re-Center
    let newAvgX = 0, newAvgY = 0;
    nodes.forEach(n => { newAvgX += n.x; newAvgY += n.y; });
    newAvgX /= nodes.length;
    newAvgY /= nodes.length;

    const shiftX = avgX - newAvgX;
    const shiftY = avgY - newAvgY;

    nodes.forEach(n => {
        n.x += shiftX;
        n.y += shiftY;
    });

    // 4. Reconstruct Edges
    const finalStrokes = [...otherStrokes];

    // Add moved nodes
    nodes.forEach(n => {
        // Remove physics props
        const { id, vx, vy, ...cleanNode } = n;
        finalStrokes.push(cleanNode);
    });

    // Re-draw edges as straight lines between new node centers
    edges.forEach(e => {
        // Calculate intersection points on the boundary of the shapes for cleaner lines
        // For simplicity, just center-to-center for now
        finalStrokes.push({
            type: 'stroke',
            color: e.stroke.color,
            width: e.stroke.width,
            points: generateLinePoints(e.source.x, e.source.y, e.target.x, e.target.y)
        });
    });

    return finalStrokes;
};

// Helper: Check proximity
const isPointNearNode = (point, node) => {
    const dist = Math.hypot(point.x - node.x, point.y - node.y);
    const radius = node.radius || (Math.max(node.width, node.height) / 2);
    return dist < radius + 50; // 50px buffer
};

// Helper: Generate straight line points
const generateLinePoints = (x1, y1, x2, y2) => {
    const points = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        points.push({
            x: x1 + (x2 - x1) * t,
            y: y1 + (y2 - y1) * t
        });
    }
    return points;
};
