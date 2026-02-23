import clsx from 'clsx';
import domtoimage from 'dom-to-image-more';
import { jsPDF } from 'jspdf';
import { recognizeText, evaluateContent } from '../utils/smartFeatures';
import { initializeSpeechRecognition, parseVoiceCommand } from '../utils/voiceHandler';
import { Camera, Maximize, Minimize, Eraser, Pen, Trash2, Sparkles, Palette, Mic, Download, Box, Code, TrendingUp, ToggleLeft, ToggleRight, Network } from 'lucide-react';
import { useRef, useState } from 'react';
import Webcam from 'react-webcam';
import CanvasLayer from './CanvasLayer';
import VoxelLayer from './VoxelLayer';
import GraphOverlay from './GraphOverlay';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';

const BoardLayout = () => {
    // Using Refs for things that don't need re-renders
    const webcamRef = useRef(null);
    const containerRef = useRef(null);
    const pipCanvasRef = useRef(null);
    const gestureStateRef = useRef(null); // Shared state for 3D cursor

    // UI State
    const [isPipActive, setIsPipActive] = useState(true);
    const [pipSize, setPipSize] = useState(1); // 0=Small, 1=Medium, 2=Large
    const [isFullScreen, setIsFullScreen] = useState(false);
    const [aiMessage, setAiMessage] = useState("");
    const [isListening, setIsListening] = useState(false);
    const [isVoxelMode, setIsVoxelMode] = useState(false);
    const [autoAnalyze, setAutoAnalyze] = useState(false); // Default OFF per user request
    const [showDownloadMenu, setShowDownloadMenu] = useState(false);
    const [aiResponse, setAiResponse] = useState({ visible: false, type: '', content: '' });

    // Phase 2 State
    const [graphEquation, setGraphEquation] = useState(null);
    const [generatedCode, setGeneratedCode] = useState(null);

    const recognitionRef = useRef(null);

    // Tools State
    const [activeColor, setActiveColor] = useState('#00ffcc');
    const [activeTool, setActiveTool] = useState('pen'); // 'pen' | 'eraser' | 'laser' | 'stamp'
    const [activeStamp, setActiveStamp] = useState('star');
    const [showStampMenu, setShowStampMenu] = useState(false);
    const canvasLayerRef = useRef(null); // To call clear functions

    const colors = [
        { name: 'Neon', value: '#00ffcc' },
        { name: 'White', value: '#ffffff' },
        { name: 'Red', value: '#ef4444' },
        { name: 'Yellow', value: '#eab308' },
        { name: 'Blue', value: '#3b82f6' }
    ];

    const speakText = (text) => {
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel(); // Stop previous
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 1.1; // Slightly faster
            utterance.pitch = 1.0;
            window.speechSynthesis.speak(utterance);
        }
    };

    const handleClearBoard = () => {
        if (canvasLayerRef.current) canvasLayerRef.current.clear();
        setAiMessage("Board Cleared");
        setGraphEquation(null);
        setGeneratedCode(null);
    };

    const handleDownload = async (format = 'png') => {
        setAiMessage(`Exporting as ${format.toUpperCase()}...`);

        if (containerRef.current) {
            try {
                const node = containerRef.current;

                // dom-to-image configuration
                const config = {
                    bgcolor: '#111827', // slate-900
                    quality: 1,
                    width: node.scrollWidth,
                    height: node.scrollHeight,
                    style: {
                        transform: 'scale(1)', // Start normally
                        transformOrigin: 'top left'
                    },
                    filter: (node) => {
                        return !node.classList?.contains('export-ignore');
                    }
                };

                const dataUrl = await domtoimage.toPng(node, config);

                if (format === 'png') {
                    const link = document.createElement('a');
                    link.download = `smart-board-${Date.now()}.png`;
                    link.href = dataUrl;
                    link.click();
                } else if (format === 'pdf') {
                    const img = new Image();
                    img.src = dataUrl;
                    img.onload = () => {
                        const pdf = new jsPDF({
                            orientation: 'landscape',
                            unit: 'px',
                            format: [node.scrollWidth, node.scrollHeight]
                        });
                        pdf.addImage(img, 'PNG', 0, 0, node.scrollWidth, node.scrollHeight);
                        pdf.save(`smart-board-${Date.now()}.pdf`);
                    };
                }
                setAiMessage("Export Complete");
            } catch (err) {
                console.error("Export Error:", err);
                setAiMessage("Export Failed");
            }
        }
    };

    const toggleVoice = () => {
        if (isListening) {
            recognitionRef.current?.stop();
        } else {
            const recognition = initializeSpeechRecognition(
                (transcript) => {
                    const cmd = parseVoiceCommand(transcript);
                    if (cmd) {
                        setAiMessage(`Voice: ${transcript}`);
                        if (cmd.type === 'CLEAR') handleClearBoard();
                        if (cmd.type === 'SUMMARIZE') handleSummarize();
                        if (cmd.type === 'COLOR') setActiveColor(cmd.value);
                    } else {
                        setAiMessage(`Unknown: ${transcript}`);
                    }
                },
                (status) => {
                    setIsListening(status === 'listening');
                }
            );
            if (recognition) {
                recognitionRef.current = recognition;
                recognition.start();
            }
        }
    };

    const handleSummarize = async () => {
        setAiMessage("Reading Board...");
        if (canvasLayerRef.current) {
            const canvas = canvasLayerRef.current.getCanvas();
            const text = await recognizeText(canvas);
            setAiMessage("Summarizing...");

            const result = await evaluateContent(text);

            // Text to speech
            const speakContent = result.content.length > 200 ? "Here is the summary." : result.content;
            speakText(speakContent);

            // Update UI State for HTML Overlay
            setAiMessage(""); // Clear loading
            setAiResponse({
                visible: true,
                type: result.type,
                content: result.content
            });

            // Auto-hide after 15s if it's just a summary
            if (result.type === 'SUMMARY' || result.type === 'MATH') {
                setTimeout(() => setAiResponse(prev => ({ ...prev, visible: false })), 15000);
            }
        }
    };

    const handleAnalyze = async (forcedMode = null) => {
        setAiMessage(forcedMode ? `Generating ${forcedMode}...` : "Analyzing...");
        if (canvasLayerRef.current) {
            const canvas = canvasLayerRef.current.getCanvas();
            const text = await recognizeText(canvas);
            const result = await evaluateContent(text, forcedMode);
            setAiMessage(""); // Clear overlay

            // Handle Specific Types
            if (result.type === 'GRAPH') {
                setGraphEquation(result.content);
                speakText(`Graphing ${result.content}`);
            }
            else if (result.type === 'CODE') {
                setGeneratedCode(result.content);
                speakText("Code generated.");
            }
            else {
                // MATH, SUMMARY, or Error -> Use new UI Card
                setAiResponse({
                    visible: true,
                    type: result.type,
                    content: result.content
                });

                // Speak simplified result
                const speakContent = result.type === 'MATH'
                    ? (result.content.split('=')[1] || "Answer calculated")
                    : (result.content.length > 200 ? "Here is the analysis." : result.content);
                speakText(speakContent);

                // Auto-hide valid results
                if (result.type !== 'ERROR') {
                    setTimeout(() => setAiResponse(prev => ({ ...prev, visible: false })), 20000);
                }
            }
        }
    };

    // Auto-check trigger (for auto-analyze mode)
    const handleSmartCheck = (canvas) => {
        if (autoAnalyze) handleAnalyze();
    };

    const toggleFullScreen = () => {
        if (!document.fullscreenElement) {
            containerRef.current.requestFullscreen().catch(err => {
                console.error(`Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
            });
            setIsFullScreen(true);
        } else {
            document.exitFullscreen();
            setIsFullScreen(false);
        }
    };


    // Presentation Mode State
    const [pages, setPages] = useState([]);
    const [currentPage, setCurrentPage] = useState(0);

    const savePage = () => {
        if (canvasLayerRef.current) {
            const canvas = canvasLayerRef.current.getCanvas();
            const data = canvas.toDataURL();
            const newPages = [...pages];
            newPages[currentPage] = data;
            setPages(newPages);
            return newPages; // Return for immediate use
        }
        return pages;
    };

    const loadPage = (index, currentPages) => {
        if (canvasLayerRef.current) {
            const ctx = canvasLayerRef.current.getCanvas().getContext('2d');
            const data = currentPages[index];
            canvasLayerRef.current.clear(); // Clear first

            if (data) {
                const img = new Image();
                img.src = data;
                img.onload = () => {
                    ctx.drawImage(img, 0, 0);
                };
            }
        }
    };

    const changePage = (direction) => {
        const updatedPages = savePage();
        const newIndex = currentPage + direction;

        if (newIndex >= 0) {
            setCurrentPage(newIndex);
            loadPage(newIndex, updatedPages);
            setAiMessage(`Page ${newIndex + 1}`);
        }
    };

    return (
        <div ref={containerRef} className="relative w-full h-full bg-slate-900 group">
            {/* 1. Webcam Layer (Bottom) */}
            <div className="absolute inset-0 z-0 flex items-center justify-center overflow-hidden">
                <Webcam
                    ref={webcamRef}
                    className="w-full h-full object-cover transform -scale-x-100"
                    videoConstraints={{
                        facingMode: "user",
                        width: 1280,
                        height: 720
                    }}
                    audio={false}
                />
            </div>

            {/* 2. Drawing Canvas Layer (Middle) */}
            <div className="absolute inset-0 z-10 pointer-events-none">
                <CanvasLayer
                    ref={canvasLayerRef}
                    webcamRef={webcamRef}
                    isPipActive={isPipActive}
                    onSmartCheck={handleSmartCheck}
                    activeColor={activeColor}
                    activeTool={activeTool}
                    activeStamp={activeStamp}
                    pipCanvasRef={pipCanvasRef}
                    gestureState={gestureStateRef}
                    disableSmartCheck={isVoxelMode || !autoAnalyze}
                />
            </div>

            {/* 2.5 Voxel Layer (Overlay) */}
            {isVoxelMode && <VoxelLayer gestureState={gestureStateRef} />}

            {/* 2.6 Graph Overlay */}
            {graphEquation && <GraphOverlay equation={graphEquation} onClose={() => setGraphEquation(null)} />}

            {/* 2.7 AI Response Card (Premium Glassmorphism) */}
            {aiResponse.visible && (
                <div className="absolute right-8 bottom-32 max-w-sm z-50 animate-in fade-in slide-in-from-right-10 duration-500">
                    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/60 backdrop-blur-md shadow-2xl p-6">
                        {/* Glow Effect */}
                        <div className="absolute -top-10 -right-10 w-32 h-32 bg-cyan-500/20 rounded-full blur-3xl pointer-events-none" />
                        <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-purple-500/20 rounded-full blur-3xl pointer-events-none" />

                        {/* Header */}
                        <div className="flex items-center gap-2 mb-3 border-b border-white/10 pb-2 relative z-10">
                            <Sparkles className="text-cyan-400 w-5 h-5" />
                            <span className="text-sm font-bold text-white/90 tracking-wider">AI INSIGHT</span>
                            <button
                                onClick={() => setAiResponse(prev => ({ ...prev, visible: false }))}
                                className="ml-auto text-white/50 hover:text-white transition-colors"
                            >
                                <Maximize className="w-4 h-4 rotate-45" /> {/* Close Icon */}
                            </button>
                        </div>

                        {/* Content */}
                        <div className="text-white/80 leading-relaxed font-light text-md relative z-10">
                            {aiResponse.type === 'MATH' && <div className="font-mono text-cyan-300 text-lg my-2">{aiResponse.content}</div>}
                            {aiResponse.type !== 'MATH' && (
                                <p className="whitespace-pre-wrap">{aiResponse.content}</p>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="mt-4 flex justify-end relative z-10">
                            <span className="text-[10px] text-white/30 uppercase tracking-widest">Groq LLaMA 3</span>
                        </div>
                    </div>
                </div>
            )}

            {/* 2.7 Code Gen Modal */}
            {generatedCode && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-10">
                    <div className="bg-slate-900 border border-white/20 rounded-2xl w-full max-w-4xl max-h-[80vh] flex flex-col shadow-2xl overflow-hidden">
                        <div className="flex justify-between items-center p-4 border-b border-white/10 bg-white/5">
                            <span className="text-white font-semibold">Generated Code (Tailwind)</span>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => navigator.clipboard.writeText(generatedCode)}
                                    className="px-3 py-1 bg-cyan-500/20 text-cyan-400 rounded hover:bg-cyan-500/30 text-sm"
                                >
                                    Copy
                                </button>
                                <button
                                    onClick={() => setGeneratedCode(null)}
                                    className="text-white/50 hover:text-white"
                                >
                                    ✕
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 overflow-auto p-4">
                            <SyntaxHighlighter language="html" style={vscDarkPlus}>
                                {generatedCode}
                            </SyntaxHighlighter>
                        </div>
                    </div>
                </div>
            )}

            {/* 3. UI Layer (Top) */}
            <div className="absolute top-4 right-4 z-50 flex gap-4 items-start">

                {/* PIP View (Stays Top Right) */}
                <div className="flex flex-col gap-2 items-end">
                    <div
                        onClick={() => setPipSize((s) => (s + 1) % 3)}
                        className={clsx(
                            "transition-all duration-300 ease-in-out border-2 border-white/20 rounded-xl overflow-hidden shadow-2xl bg-black/80 backdrop-blur-sm relative cursor-pointer hover:border-white/40",
                            isPipActive ? "opacity-100" : "w-0 h-0 opacity-0 overflow-hidden",
                            pipSize === 0 && "w-48 h-28",
                            pipSize === 1 && "w-64 h-36",
                            pipSize === 2 && "w-96 h-56"
                        )}>
                        <canvas
                            ref={pipCanvasRef}
                            className="absolute inset-0 w-full h-full object-contain"
                            width={320}
                            height={180}
                        />

                        {/* PIP OVERLAYS (Mini Features) */}
                        {graphEquation && (
                            <div className="absolute inset-0 z-10 bg-black/80 flex items-center justify-center p-2">
                                <GraphOverlay equation={graphEquation} isMini={true} />
                            </div>
                        )}
                        {generatedCode && (
                            <div className="absolute inset-0 z-10 bg-black/90 flex flex-col items-center justify-center text-center p-4">
                                <Code size={32} className="text-blue-400 mb-2" />
                                <span className="text-[10px] text-white/50">Code Generated</span>
                                <span className="text-[8px] text-white/30">Check Main Screen</span>
                            </div>
                        )}

                        <div className="absolute inset-0 flex items-end justify-center pointer-events-none p-2">
                            <span className="text-white/70 text-[10px] bg-black/50 px-2 rounded-full">
                                {aiMessage || (pipSize === 2 ? "Click to resize" : "Smart View")}
                            </span>
                        </div>
                    </div>

                    {/* Controls */}
                    <div className="flex gap-2 export-ignore">
                        <button
                            onClick={() => setIsPipActive(!isPipActive)}
                            className="p-3 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md text-white transition-all shadow-lg hover:scale-105"
                        >
                            <Camera size={24} />
                        </button>
                        <button
                            onClick={toggleFullScreen}
                            className="p-3 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md text-white transition-all shadow-lg hover:scale-105"
                        >
                            {isFullScreen ? <Minimize size={24} /> : <Maximize size={24} />}
                        </button>
                    </div>
                </div>

            </div>

            {/* Vertical Toolbar (Moved to Left Side) */}
            <div className="absolute left-4 top-1/2 transform -translate-y-1/2 z-50 flex flex-col gap-3 p-3 bg-black/40 backdrop-blur-md rounded-2xl border border-white/10 shadow-xl export-ignore">

                {/* Drawing Tools */}
                <div className="flex flex-col gap-2 border-b border-white/10 pb-2">
                    <span className="text-[10px] text-white/40 font-mono text-center">TOOLS</span>
                    <button
                        onClick={() => setActiveTool('pen')}
                        className={clsx(
                            "p-2 rounded-lg transition-colors",
                            activeTool === 'pen' ? "bg-white/20 text-white" : "text-white/70 hover:text-white hover:bg-white/10"
                        )}
                        title="Pen Tool"
                    >
                        <Pen size={24} />
                    </button>
                    <button
                        onClick={() => setActiveTool('eraser')}
                        className={clsx(
                            "p-2 rounded-lg transition-colors",
                            activeTool === 'eraser' ? "bg-white/20 text-white" : "text-white/70 hover:text-white hover:bg-white/10"
                        )}
                        title="Eraser Tool"
                    >
                        <Eraser size={24} />
                    </button>
                    <button
                        onClick={() => setActiveTool('laser')}
                        className={clsx(
                            "p-2 rounded-lg transition-colors",
                            activeTool === 'laser' ? "bg-red-500/20 text-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]" : "text-white/70 hover:text-red-400 hover:bg-white/10"
                        )}
                        title="Laser Pointer"
                    >
                        <div className="w-6 h-6 rounded-full border-2 border-current flex items-center justify-center">
                            <div className="w-1 h-1 bg-current rounded-full" />
                        </div>
                    </button>

                    {/* Stamp Tool */}
                    <div className="relative group">
                        <button
                            onClick={() => {
                                setActiveTool(activeTool === 'stamp' ? 'pen' : 'stamp');
                                setShowStampMenu(!showStampMenu);
                            }}
                            className={clsx(
                                "p-2 rounded-lg transition-colors",
                                activeTool === 'stamp' ? "bg-purple-500/20 text-purple-400" : "text-white/70 hover:text-purple-400 hover:bg-white/10"
                            )}
                            title="Stamps"
                        >
                            <Box size={24} />
                        </button>
                        {/* Stamp Menu */}
                        {showStampMenu && (
                            <div className="absolute left-full top-0 ml-2 bg-black/90 p-2 rounded-xl border border-white/20 flex flex-col gap-2 w-12 z-50 animate-in fade-in zoom-in slide-in-from-left-2">
                                {['star', 'heart', 'cloud', 'check'].map(shape => (
                                    <button
                                        key={shape}
                                        onClick={() => { setActiveStamp(shape); setActiveTool('stamp'); }}
                                        className={clsx(
                                            "p-1 rounded hover:bg-white/20 text-white/70 hover:text-white transition-all",
                                            activeStamp === shape ? "text-purple-400 font-bold bg-white/10" : ""
                                        )}
                                        title={shape}
                                    >
                                        {/* Simple Icons for Stamps */}
                                        {shape === 'star' && '⭐'}
                                        {shape === 'heart' && '❤️'}
                                        {shape === 'cloud' && '☁️'}
                                        {shape === 'check' && '✅'}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Mind Map Tidy */}
                    <button
                        onClick={() => {
                            if (canvasLayerRef.current) canvasLayerRef.current.tidy();
                            speakText("Tidying up!");
                        }}
                        className="p-2 text-white/70 hover:text-cyan-400 hover:bg-white/10 rounded-lg transition-colors"
                        title="Smart Tidy"
                    >
                        <Network size={24} />
                    </button>
                </div>

                {/* Color Picker - Fixed Visibility */}
                <div className="flex flex-col gap-2 pb-2 border-b border-white/10 items-center">
                    {colors.map((c) => (
                        <button
                            key={c.name}
                            onClick={() => setActiveColor(c.value)}
                            className={clsx(
                                "w-6 h-6 rounded-full border-2 transition-transform hover:scale-110",
                                activeColor === c.value ? "border-white scale-125 ring-2 ring-white/30" : "border-white/20 ring-0"
                            )}
                            style={{ backgroundColor: c.value }}
                            title={c.name}
                        />
                    ))}
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-1 border-b border-white/10 pb-2">
                    <span className="text-[10px] text-white/40 font-mono text-center">AI MAGIC</span>

                    <button
                        onClick={() => handleAnalyze()}
                        className="p-2 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors group relative"
                        title="Auto Detect (Magic)"
                    >
                        <Sparkles size={24} className="text-amber-400 group-hover:animate-spin-slow" />
                    </button>

                    <button
                        onClick={() => handleAnalyze('CODE')}
                        className="p-2 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                        title="Generate Code from Wireframe"
                    >
                        <Code size={24} className="text-blue-400" />
                    </button>

                    <button
                        onClick={() => handleAnalyze('GRAPH')}
                        className="p-2 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                        title="Graph Equation"
                    >
                        <TrendingUp size={24} className="text-green-400" />
                    </button>
                </div>

                {/* Toggles */}
                <div className="flex flex-col gap-2 items-center border-b border-white/10 pb-2">
                    <button
                        onClick={() => setAutoAnalyze(!autoAnalyze)}
                        className={clsx(
                            "flex flex-col items-center p-1 rounded-lg transition-colors",
                            autoAnalyze ? "text-green-400" : "text-white/40"
                        )}
                        title={autoAnalyze ? "Auto Analysis ON" : "Auto Analysis OFF"}
                    >
                        {autoAnalyze ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
                        <span className="text-[8px] font-bold">AUTO</span>
                    </button>
                </div>

                <button
                    onClick={toggleVoice}
                    className={clsx(
                        "p-2 rounded-lg transition-colors",
                        isListening ? "text-red-500 animate-pulse bg-red-500/20" : "text-white/70 hover:text-white hover:bg-white/10"
                    )}
                    title="Voice Control"
                >
                    <Mic size={24} />
                </button>
                {/* Export Options */}
                <div className="flex flex-col gap-1 items-center border-t border-white/10 pt-2 relative">
                    <button
                        onClick={() => setShowDownloadMenu(!showDownloadMenu)}
                        className={clsx(
                            "text-white/70 hover:text-white transition-colors p-2 rounded-lg",
                            showDownloadMenu && "bg-white/10 text-white"
                        )}
                        title="Export"
                    >
                        <Download size={24} />
                    </button>
                    {/* Click Menu */}
                    {showDownloadMenu && (
                        <div className="absolute left-full top-0 ml-2 bg-black/90 backdrop-blur-md rounded-lg border border-white/20 p-2 flex flex-col gap-2 w-28 shadow-2xl animate-in fade-in zoom-in duration-200 z-[60]">
                            <button
                                onClick={() => { handleDownload('png'); setShowDownloadMenu(false); }}
                                className="text-xs text-white hover:bg-white/20 p-2 rounded text-left flex items-center gap-2"
                            >
                                <span className="bg-cyan-500/20 text-cyan-400 px-1 rounded text-[10px] font-bold">PNG</span> Image
                            </button>
                            <button
                                onClick={() => { handleDownload('pdf'); setShowDownloadMenu(false); }}
                                className="text-xs text-white hover:bg-white/20 p-2 rounded text-left flex items-center gap-2"
                            >
                                <span className="bg-red-500/20 text-red-400 px-1 rounded text-[10px] font-bold">PDF</span> Document
                            </button>
                        </div>
                    )}
                </div>
                <button
                    onClick={handleClearBoard}
                    className="p-2 text-red-400 hover:text-red-300 hover:bg-white/10 rounded-lg transition-colors"
                    title="Clear Board"
                >
                    <Trash2 size={24} />
                </button>

                <button
                    onClick={() => setIsVoxelMode(!isVoxelMode)}
                    className={clsx(
                        "p-2 rounded-lg transition-colors",
                        isVoxelMode ? "text-cyan-400 bg-cyan-400/20" : "text-white/70 hover:text-white hover:bg-white/10"
                    )}
                    title="3D Voxel Mode"
                >
                    <Box size={24} />
                </button>
            </div>

            {/* Presentation Controls (Bottom Center) */}
            <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 z-50 flex items-center gap-4 bg-black/50 backdrop-blur-md px-4 py-2 rounded-full border border-white/10 shadow-xl export-ignore">
                <button
                    onClick={() => changePage(-1)}
                    disabled={currentPage === 0}
                    className="text-white/70 hover:text-white disabled:opacity-30 disabled:hover:text-white/70 transition-colors bg-white/5 p-2 rounded-full"
                >
                    ←
                </button>
                <div className="flex flex-col items-center">
                    <span className="text-white font-bold text-lg leading-none">{currentPage + 1}</span>
                    <span className="text-white/40 text-[10px] uppercase tracking-wider">Page</span>
                </div>
                <button
                    onClick={() => changePage(1)}
                    className="text-white/70 hover:text-white transition-colors bg-white/5 p-2 rounded-full"
                >
                    →
                </button>
            </div>

            {/* Global Message Overlay */}
            {aiMessage && (
                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-40 bg-black/80 backdrop-blur-md px-8 py-4 rounded-2xl border border-white/10 shadow-2xl animate-in zoom-in fade-in duration-300 export-ignore">
                    <span className="text-xl font-medium text-white shadow-glow">{aiMessage}</span>
                </div>
            )}
        </div>
    );
};

export default BoardLayout;
