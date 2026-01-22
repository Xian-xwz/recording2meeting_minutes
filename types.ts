export enum AppStep {
  UPLOAD = 'UPLOAD',
  TRANSCRIBING = 'TRANSCRIBING',
  EDIT_TRANSCRIPT = 'EDIT_TRANSCRIPT',
  GENERATING_MINUTES = 'GENERATING_MINUTES',
  EDIT_MINUTES = 'EDIT_MINUTES',
}

export type Language = 'zh-CN' | 'zh-TW' | 'en';

export interface ProcessingState {
  step: AppStep;
  audioFile: File | null;
  transcript: string;
  minutes: string;
  error: string | null;
  language: Language;
}

export interface AudioUploadProps {
  onFileSelect: (file: File) => void;
  translations: Record<string, string>;
}

export interface EditorProps {
  title: string;
  subtitle?: string;
  value: string;
  onChange: (value: string) => void;
  onConfirm: () => void;
  onBack?: () => void;
  isMarkdown?: boolean;
  isLoading?: boolean;
  loadingText?: string;
  confirmLabel?: string;
  translations: Record<string, string>;
}
