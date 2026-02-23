export const initializeSpeechRecognition = (onCommand, onStatusChange) => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
        console.error("Speech Recognition not supported");
        return null;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();

    recognition.continuous = true;
    recognition.lang = 'en-US';
    recognition.interimResults = true; // Faster feedback
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
        if (onStatusChange) onStatusChange('listening');
    };

    recognition.onend = () => {
        if (onStatusChange) onStatusChange('idle');
    };

    recognition.onerror = (event) => {
        if (event.error === 'no-speech') {
            return; // Ignore silence
        }
        console.error("Speech Error:", event.error);
        if (onStatusChange) onStatusChange('error');
    };

    recognition.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
                const transcript = event.results[i][0].transcript.toLowerCase().trim();
                console.log("Final Voice Command:", transcript);
                onCommand(transcript);
            }
        }
    };

    return recognition;
};

export const parseVoiceCommand = (transcript) => {
    // Return action type and value
    const t = transcript.trim();
    if (t.includes("clear")) return { type: "CLEAR" };
    if (t.includes("delete") || t.includes("erase")) return { type: "CLEAR" };
    if (transcript.includes("summary") || transcript.includes("summarize")) return { type: "SUMMARIZE" };

    // Colors
    if (transcript.includes("red")) return { type: "COLOR", value: "#ef4444" }; // Tailwind red-500
    if (transcript.includes("blue")) return { type: "COLOR", value: "#3b82f6" }; // Tailwind blue-500
    if (transcript.includes("green")) return { type: "COLOR", value: "#22c55e" }; // Tailwind green-500
    if (transcript.includes("yellow")) return { type: "COLOR", value: "#eab308" }; // Tailwind yellow-500
    if (transcript.includes("white")) return { type: "COLOR", value: "#ffffff" };
    if (transcript.includes("cyan") || transcript.includes("neon")) return { type: "COLOR", value: "#00ffcc" };

    return null;
};
