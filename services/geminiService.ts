import { GoogleGenAI } from "@google/genai";
import { MODEL_FLASH, PROMPTS } from "../constants";
import { fileToGenerativePart } from "../utils/fileHelpers";
import { Language } from "../types";

// Initialize the API client
const getAiClient = () => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    throw new Error("API_KEY environment variable is missing.");
  }
  return new GoogleGenAI({ apiKey });
};

export const transcribeAudio = async (audioFile: File, language: Language): Promise<string> => {
  const ai = getAiClient();
  const prompts = PROMPTS[language];
  
  try {
    const audioPart = await fileToGenerativePart(audioFile);

    const response = await ai.models.generateContent({
      model: MODEL_FLASH,
      contents: {
        parts: [
            audioPart,
            { text: prompts.transcribeUser }
        ]
      },
      config: {
        systemInstruction: prompts.transcribeSystem,
        temperature: 0.4, 
      },
    });

    const text = response.text;
    if (!text) throw new Error("No transcription generated.");
    return text;

  } catch (error) {
    console.error("Transcription error:", error);
    throw error;
  }
};

export const generateMeetingMinutes = async (transcript: string, language: Language): Promise<string> => {
  const ai = getAiClient();
  const prompts = PROMPTS[language];

  try {
    const response = await ai.models.generateContent({
      model: MODEL_FLASH,
      contents: {
        parts: [
            { text: prompts.minutesUser + transcript }
        ]
      },
      config: {
        systemInstruction: prompts.minutesSystem,
        temperature: 0.7,
      },
    });

    const text = response.text;
    if (!text) throw new Error("No minutes generated.");
    return text;

  } catch (error) {
    console.error("Minutes generation error:", error);
    throw error;
  }
};
