import React, { useEffect, useRef } from 'react';
import functionPlot from 'function-plot/dist/function-plot.js';

const GraphOverlay = ({ equation, onClose, isMini = false }) => {
    const rootRef = useRef(null);

    useEffect(() => {
        if (!equation || !rootRef.current) return;

        try {
            const width = isMini ? 250 : 500;
            const height = isMini ? 150 : 300;

            functionPlot({
                target: rootRef.current,
                width,
                height,
                yAxis: { domain: [-10, 10] },
                grid: true,
                data: [
                    {
                        fn: equation.startsWith("y=") ? equation.split("=")[1] : equation,
                        color: '#00ffcc'
                    }
                ],
                tip: {
                    xLine: !isMini,
                    yLine: !isMini
                }
            });
        } catch (e) {
            console.error("Graph Error:", e);
        }
    }, [equation, isMini]);

    return (
        <div className={isMini
            ? "absolute inset-0 bg-black/90 flex flex-col items-center justify-center pointer-events-none"
            : "absolute top-20 left-1/2 transform -translate-x-1/2 bg-black/90 border-2 border-cyan-500 rounded-xl p-4 shadow-2xl z-50 animate-in fade-in zoom-in duration-300"
        }>
            {!isMini && (
                <div className="flex justify-between items-center mb-2 w-full">
                    <span className="text-cyan-400 font-mono text-sm">{equation.startsWith("y=") || equation.startsWith("f(x)=") ? equation : `y = ${equation}`}</span>
                    <button
                        onClick={onClose}
                        className="text-white/50 hover:text-white"
                    >
                        ✕
                    </button>
                </div>
            )}
            <div ref={rootRef} className={isMini ? "opacity-90" : "bg-white/5 rounded-lg overflow-hidden"} />
        </div>
    );
};

export default GraphOverlay;
