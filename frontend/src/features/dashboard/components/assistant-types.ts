export type LabAssistantTopic = "intake" | "report" | "analytics" | "billing" | "settings";
export type LabAssistantIntent = LabAssistantTopic | "clinical" | "fallback";

export interface LabAssistantCopy {
  direction: string;
  buttonLabel: string;
  agentName: string;
  status: string;
  subtitle: string;
  languageLabel: string;
  translationDraftLabel: string;
  closeLabel: string;
  languageLoadError: string;
  privacyNotice: string;
  welcome: string;
  suggestedQuestionsLabel: string;
  inputLabel: string;
  placeholder: string;
  sendLabel: string;
  footerNote: string;
  questions: Record<LabAssistantTopic, string>;
  replies: Record<LabAssistantIntent, string>;
  actions: Record<LabAssistantTopic, string>;
  keywords: Record<LabAssistantTopic | "clinical", string[]>;
}
