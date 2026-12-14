export interface DocumentationCard {
  title: string;
  description: string;
}

export interface DocumentationEndpoint {
  path: string;
  description: string;
}

export interface DocumentationCallout {
  tone: string;
  text: string;
}

export interface DocumentationSection {
  id: string;
  eyebrow: string;
  title: string;
  paragraphs?: string[];
  afterList?: string[];
  items?: string[];
  listType?: string;
  cards?: DocumentationCard[];
  endpoints?: DocumentationEndpoint[];
  callout?: DocumentationCallout;
}

export interface DocumentationCopy {
  metadata: {
    title: string;
    description: string;
    openGraphTitle: string;
    openGraphDescription: string;
  };
  navDocumentation: string;
  home: string;
  hero: {
    eyebrow: string;
    title: string;
    description: string;
    tags: string[];
  };
  languagePicker: string;
  languageDraftLabel: string;
  languageReviewNote: string;
  contentsTitle: string;
  sections: DocumentationSection[];
  cta: {
    title: string;
    description: string;
    button: string;
  };
}
