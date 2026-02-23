import Tesseract from 'tesseract.js';
import Groq from 'groq-sdk';

// Initialize Groq (User requires their key usually, handling safely)
// We'll try to get it from env or localStorage
const getGroqClient = () => {
    const apiKey = localStorage.getItem('GROQ_API_KEY') || import.meta.env.VITE_GROQ_API_KEY;
    if (!apiKey) return null;
    return new Groq({ apiKey, dangerouslyAllowBrowser: true });
};

export const recognizeText = async (canvas) => {
    if (!canvas) return "";

    // Convert canvas to image blob/url
    const dataUrl = canvas.toDataURL('image/png');

    try {
        const { data: { text } } = await Tesseract.recognize(
            dataUrl,
            'eng',
            { logger: m => console.log(m) } // Optional logger
        );
        return text.trim();
    } catch (err) {
        console.error("OCR Error:", err);
        return "";
    }
};

export const evaluateContent = async (text, forcedMode = null) => {
    const groq = getGroqClient();
    if (!groq) return { type: 'ERROR', content: 'No API Key' };

    // Handle Empty Input
    if (!text || text.trim().length === 0) {
        return { type: 'WARNING', content: 'The board is empty. Please draw or write something first.' };
    }

    // Heuristic Check First (Faster)
    const lower = text.toLowerCase();

    // Quick Image Check (Only if not forced)
    if (!forcedMode) {
        const imageMap = {
            'cat': 'https://cataas.com/cat',
            'dog': 'https://images.dog.ceo/breeds/retriever-golden/n02099601_3004.jpg',
            'graph': 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1b/Normal_distribution_pdf.png/320px-Normal_distribution_pdf.png'
        };
        for (const [key, url] of Object.entries(imageMap)) {
            if (lower.includes(key)) return { type: 'IMAGE', keyword: key, url };
        }
    }

    try {
        let systemPrompt = `You are the brain of a smart whiteboard. Analyze the messy handwritten text from OCR.
                    1. MATH: If it looks like a math problem solve it. Return STRICTLY: "MATH: <Equation> = <Answer>"
                    2. GRAPH: If it is a function (e.g. "y=x^2", "sin(x)"), return STRICTLY: "GRAPH: <Equation>"
                    3. CODE: If user asks for code/website (e.g. "hero section", "login page"), generate HTML+Tailwind. Return STRICTLY: "CODE: <HTML_CONTENT>"
                    4. SUMMARY: Otherwise, explain/summarize broadly (max 3 bullet points).
                       - If text is short (e.g. "CNN", "LLM"), DEFINE it.
                       - If text is unclear, make a best guess.
                       - Return STRICTLY: "SUMMARY: <Text>"`;

        // Override Prompt for Forced Modes
        if (forcedMode === 'CODE') {
            systemPrompt = `You are a UI Generator. Valid input text describes a wireframe or website component. 
             Generate a single HTML file with Tailwind CSS based on the text. 
             Return STRICTLY: "CODE: <HTML_CONTENT>"`;
        } else if (forcedMode === 'GRAPH') {
            systemPrompt = `You are a Math Parser. Extract the function equation from the text for graphing.
             Return STRICTLY: "GRAPH: <Equation>"`;
        }

        const completion = await groq.chat.completions.create({
            messages: [
                {
                    role: "system",
                    content: systemPrompt
                },
                {
                    role: "user",
                    content: text
                }
            ],
            model: "llama-3.1-8b-instant",
        });

        const response = completion.choices[0]?.message?.content || "";

        if (response.startsWith("MATH:")) {
            return { type: 'MATH', content: response.replace("MATH:", "").trim() };
        } else if (response.startsWith("GRAPH:")) {
            return { type: 'GRAPH', content: response.replace("GRAPH:", "").trim() };
        } else if (response.startsWith("CODE:")) {
            return { type: 'CODE', content: response.replace("CODE:", "").trim() };
        } else if (response.startsWith("SUMMARY:")) {
            return { type: 'SUMMARY', content: response.replace("SUMMARY:", "").trim() };
        } else {
            // Fallback
            return { type: 'SUMMARY', content: response };
        }

    } catch (e) {
        // Log the error for debugging
        console.error("Groq API Error:", e);
        return { type: 'ERROR', content: 'Failed to evaluate content with AI.' };
    }
};
