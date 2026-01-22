import { Language } from "./types";

// Model aliases based on guidelines
export const MODEL_FLASH = 'gemini-flash-latest'; 

export const LANGUAGES: { code: Language; label: string }[] = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'en', label: 'English' },
];

export const UI_TRANSLATIONS = {
  'zh-CN': {
    appTitle: '会议纪要大师',
    appDesc: '将录音转换为专业的会议纪要，支持在线编辑与 PDF 导出。',
    clickUpload: '点击上传',
    dragDrop: '或拖拽文件到这里',
    fileTypeHint: '支持 MP3, WAV, M4A (最大 500MB，长音频使用异步转录)',
    invalidFile: '请上传有效的音频文件 (MP3, WAV, M4A 等)',
    fileTooLarge: '文件过大，请使用 500MB 以下的文件。',
    transcribing: '正在转录音频...',
    transcribingDesc: '正在上传文件并提交转录任务，这可能需要几分钟。',
    generating: '正在生成纪要...',
    generatingDesc: '正在分析文本并提取关键点。',
    editTranscript: '编辑转录文本',
    editTranscriptDesc: '在生成纪要前，请检查并修正文本。',
    meetingMinutes: '会议纪要',
    meetingMinutesDesc: '最终确认纪要。您可以直接编辑下方内容。',
    back: '返回',
    generateMinutes: '生成纪要',
    downloadPdf: '下载 PDF',
    editor: '编辑器',
    markdownSupported: '支持富文本',
    preview: '预览',
    placeholder: '内容将显示在这里...',
    errorTranscribe: '转录失败，请检查 API Key 并重试。',
    errorMinutes: '生成纪要失败，请重试。',
    fileName: '文件名',
    loading: '处理中...',
  },
  'zh-TW': {
    appTitle: '會議紀錄大師',
    appDesc: '將錄音轉換為專業的會議紀錄，支持在線編輯與 PDF 導出。',
    clickUpload: '點擊上傳',
    dragDrop: '或拖拽文件到這裡',
    fileTypeHint: '支持 MP3, WAV, M4A (最大 500MB，长音频使用异步转录)',
    invalidFile: '請上傳有效的音頻文件 (MP3, WAV, M4A 等)',
    fileTooLarge: '文件過大，請使用 25MB 以下的文件。',
    transcribing: '正在轉錄音頻...',
    transcribingDesc: '根據文件大小，這可能需要幾分鐘。',
    generating: '正在生成紀錄...',
    generatingDesc: '正在分析文本並提取關鍵點。',
    editTranscript: '編輯轉錄文本',
    editTranscriptDesc: '在生成紀錄前，請檢查並修正文本。',
    meetingMinutes: '會議紀錄',
    meetingMinutesDesc: '最終確認紀錄。您可以直接編輯下方內容。',
    back: '返回',
    generateMinutes: '生成紀錄',
    downloadPdf: '下載 PDF',
    editor: '編輯器',
    markdownSupported: '支持富文本',
    preview: '預覽',
    placeholder: '內容將顯示在這裡...',
    errorTranscribe: '轉錄失敗，請檢查 API Key 並重試。',
    errorMinutes: '生成紀錄失敗，請重試。',
    fileName: '文件名',
    loading: '處理中...',
  },
  'en': {
    appTitle: 'MinuteMaster AI',
    appDesc: 'Transform your recordings into professional meeting minutes instantly.',
    clickUpload: 'Click to upload',
    dragDrop: 'or drag and drop',
    fileTypeHint: 'MP3, WAV, M4A (Max 25MB)',
    invalidFile: 'Please upload a valid audio file (MP3, WAV, M4A, etc.)',
    fileTooLarge: 'File is too large. Please use a file under 3MB. Use `vercel dev` for larger files.',
    transcribing: 'Transcribing Audio...',
    transcribingDesc: 'This may take a minute depending on the file size.',
    generating: 'Generating Minutes...',
    generatingDesc: 'Analyzing the transcript and extracting key points.',
    editTranscript: 'Edit Transcript',
    editTranscriptDesc: 'Review and correct the text before generating minutes.',
    meetingMinutes: 'Meeting Minutes',
    meetingMinutesDesc: 'Finalize the minutes. You can edit the content below directly.',
    back: 'Back',
    generateMinutes: 'Generate Minutes',
    downloadPdf: 'Download PDF',
    editor: 'Editor',
    markdownSupported: 'Rich Text',
    preview: 'Preview',
    placeholder: 'Content will appear here...',
    errorTranscribe: 'Failed to transcribe audio. Please check your API key and try again.',
    errorMinutes: 'Failed to generate meeting minutes. Please try again.',
    fileName: 'File Name',
    loading: 'Processing...',
  }
};

export const PROMPTS = {
  'zh-CN': {
    transcribeSystem: `你是一位专业的转录员。
你的任务是将提供的音频准确转录为清晰易读的简体中文文本。
- 如果可能，请识别不同的发言人（例如：发言人 1，发言人 2）。
- 忽略无意义的填充词（如“嗯”、“啊”），除非它们增加了含义。
- 增加段落换行以提高可读性。`,
    transcribeUser: "请准确地将此音频文件转录为简体中文。",
    minutesSystem: `你是一位专业的行政秘书。
你的任务是将提供的会议转录文本转换为结构化、专业的HTML格式会议纪要。

请直接输出HTML代码，不需要Markdown。要求如下：
- 使用 <h1> 作为主标题。
- 使用 <h2> 作为章节标题。
- 使用 <ul> 和 <li> 作为列表。
- 使用 <strong> 进行强调。
- 保持语气专业和客观。

文档结构示例：
<h1>会议纪要</h1>
<p><strong>日期：</strong> [日期]</p>
<p><strong>参会人员：</strong> [人员]</p>

<h2>执行摘要</h2>
<p>[摘要内容]</p>

<h2>议程项目</h2>
<ul><li>[项目]</li></ul>

<h2>关键讨论点</h2>
<ul><li>[讨论点]</li></ul>

<h2>决定事项</h2>
<ul><li>[决定]</li></ul>

<h2>待办事项</h2>
<ul><li>[ ] [行动] (负责人)</li></ul>
`,
    minutesUser: "这是会议转录文本：\n\n"
  },
  'zh-TW': {
    transcribeSystem: `你是一位專業的轉錄員。
你的任務是將提供的音頻準確轉錄為清晰易讀的繁體中文文本。
- 如果可能，請識別不同的發言人（例如：發言人 1，發言人 2）。
- 忽略無意義的填充詞（如“嗯”、“啊”），除非它們增加了含義。
- 增加段落換行以提高可讀性。`,
    transcribeUser: "請準確地將此音頻文件轉錄為繁體中文。",
    minutesSystem: `你是一位專業的行政秘書。
你的任務是將提供的會議轉錄文本轉換為結構化、專業的HTML格式會議紀錄。

請直接輸出HTML代碼，不需要Markdown。要求如下：
- 使用 <h1> 作為主標題。
- 使用 <h2> 作為章節標題。
- 使用 <ul> 和 <li> 作為列表。
- 使用 <strong> 進行強調。
- 保持語氣專業和客觀。

文檔結構示例：
<h1>會議紀錄</h1>
<p><strong>日期：</strong> [日期]</p>
<p><strong>與會人員：</strong> [人員]</p>

<h2>執行摘要</h2>
<p>[摘要內容]</p>

<h2>議程項目</h2>
<ul><li>[項目]</li></ul>

<h2>關鍵討論點</h2>
<ul><li>[討論點]</li></ul>

<h2>決定事項</h2>
<ul><li>[決定]</li></ul>

<h2>待辦事項</h2>
<ul><li>[ ] [行動] (負責人)</li></ul>
`,
    minutesUser: "這是會議轉錄文本：\n\n"
  },
  'en': {
    transcribeSystem: `You are an expert transcriber. 
Your task is to transcribe the audio provided into clear, readable text.
- Identify different speakers if possible (e.g., Speaker 1, Speaker 2).
- Ignore filler words like "um", "uh" unless they add meaning.
- Add paragraph breaks for readability.`,
    transcribeUser: "Please transcribe this audio file accurately in English.",
    minutesSystem: `You are a professional executive secretary.
Your task is to convert the provided meeting transcript into a structured, professional meeting minutes document in HTML format.

Output valid HTML directly. Do not use Markdown.
- Use <h1> for the main title.
- Use <h2> for section headers.
- Use <ul> and <li> for lists.
- Use <strong> for bold text.
- Keep the tone professional.

Structure example:
<h1>Meeting Minutes</h1>
<p><strong>Date:</strong> [Date]</p>
<p><strong>Attendees:</strong> [List]</p>

<h2>Executive Summary</h2>
<p>[Summary]</p>

<h2>Agenda Items</h2>
<ul><li>[Item]</li></ul>

<h2>Key Discussion Points</h2>
<ul><li>[Point]</li></ul>

<h2>Decisions Made</h2>
<ul><li>[Decision]</li></ul>

<h2>Action Items</h2>
<ul><li>[ ] [Action] (Assignee)</li></ul>
`,
    minutesUser: "Here is the meeting transcript:\n\n"
  }
};