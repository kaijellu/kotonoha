export type Language = "ru" | "en";
export const levels = ["N5", "N4", "N3", "N2", "N1"] as const;
export type Level = (typeof levels)[number];
export const modes = [
  "reading",
  "recognition",
  "meaning",
  "writing",
  "context",
  "sentence",
  "cards",
  "mistakes",
] as const;
export type Mode = (typeof modes)[number];
export type Rating = "again" | "hard" | "good" | "easy";
export type Status = "new" | "learning" | "due" | "consolidating" | "mastered";

export interface Settings {
  level: Level;
  new_goal: number;
  review_goal: number;
  theme: "light" | "dark";
  language: Language;
  furigana: boolean;
  romaji: boolean;
  preferred_modes: Mode[];
  timezone: string;
}

export interface User {
  id: number;
  name: string;
  email: string;
  settings: Settings;
}

export interface Example {
  sentence: string;
  translation: string;
  language: Language;
  source: string;
}

export interface DictionaryWord {
  id: number;
  spelling: string;
  readings: string[];
  romaji: string | null;
  ru: string[];
  en: string[];
  level: Level | null;
  pos: string | null;
  kanji: string[];
  saved_id: number | null;
  notes: string | null;
  source: string;
  examples?: Example[];
  context?: { literal: string; position: number; context_reading: string }[];
  context_reading?: string | null;
}

export interface PersonalWord {
  id: number;
  word_id: number | null;
  spelling: string;
  reading: string;
  translation: string;
  level: Level | null;
  pos: string | null;
  notes: string;
  favorite: boolean;
  tags: string[];
  collections: number[];
  status: Status;
  next_at: string | null;
  lapses: number;
}

export type WordDraft = Pick<
  PersonalWord,
  | "spelling"
  | "reading"
  | "translation"
  | "level"
  | "pos"
  | "notes"
  | "favorite"
  | "tags"
  | "collections"
>;

export interface Collection {
  id: number;
  name: string;
  count: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  size: number;
}

export interface Kanji {
  literal: string;
  meaning: string;
  strokes: number;
  radical: number | null;
  level: Level | null;
  on_readings: string[];
  kun_readings: string[];
  tracked: boolean;
  status: Status;
  correct: number;
  errors: number;
  words?: DictionaryWord[];
}

export interface Feedback {
  correct: boolean;
  skipped: boolean;
  submitted: string;
  expected: string;
  explanation: string | null;
  rating: Rating | null;
}

export interface Question {
  mode: Mode;
  prompt: string;
  hint: string;
  highlight: [number, number] | null;
  card?: { reading: string; translation: string; example: Example | null };
}

export interface Summary {
  correct: number;
  errors: number;
  skipped: number;
  accuracy: number;
  seconds: number;
  answers: (Pick<
    Feedback,
    "correct" | "skipped" | "submitted" | "expected" | "rating"
  > & {
    spelling: string;
  })[];
}

export interface Session {
  id: number;
  mode: Mode;
  index: number;
  total: number;
  question?: Question;
  feedback?: Feedback | null;
  summary?: Summary;
}

export interface Stats {
  totals: {
    sessions: number;
    seconds: number;
    answered: number;
    correct: number;
    words: number;
    mastered: number;
    kanji: number;
    mastered_kanji: number;
    reviews: number;
    due: number;
    streak: number;
    accuracy: number | null;
  };
  goals: {
    new: number;
    new_done: number;
    review_done: number;
    new_goal: number;
    review_goal: number;
  };
  series: {
    day: string;
    answered: number;
    correct: number;
    cumulative: number;
    accuracy: number;
  }[];
  statuses: { status: Status; total: number }[];
  levels: { level: Level | null; total: number; mastered: number }[];
  modes: { mode: Mode; answered: number; correct: number }[];
  difficult_words: { spelling: string; errors: number }[];
  difficult_kanji: { literal: string; errors: number }[];
  recent: PersonalWord[];
  forecast: { day: string; total: number }[];
}

export const modeLabels: Record<Mode, [string, string, string, string]> = {
  reading: [
    "Слово → чтение",
    "Word → reading",
    "Введите чтение японского слова.",
    "Enter the Japanese reading.",
  ],
  recognition: [
    "Чтение → слово",
    "Reading → word",
    "Восстановите написание по чтению и значению.",
    "Recall the spelling from its reading and meaning.",
  ],
  meaning: [
    "Слово → перевод",
    "Word → meaning",
    "Вспомните значение японского слова.",
    "Recall the meaning of the word.",
  ],
  writing: [
    "Перевод → слово",
    "Meaning → word",
    "Напишите слово по его переводу.",
    "Write the word that matches the translation.",
  ],
  context: [
    "Кандзи в слове",
    "Kanji in a word",
    "Прочитайте выделенный кандзи в контексте.",
    "Read the highlighted kanji in context.",
  ],
  sentence: [
    "Слово в предложении",
    "Word in a sentence",
    "Введите чтение выделенного слова.",
    "Enter the highlighted word’s reading.",
  ],
  cards: [
    "Карточки",
    "Flashcards",
    "Переверните карточку и оцените, как помните слово.",
    "Flip the card and grade your recall.",
  ],
  mistakes: [
    "Работа над ошибками",
    "Review mistakes",
    "Вернитесь к заданиям, в которых ошибались.",
    "Return to questions you previously missed.",
  ],
};

export const statusLabels: Record<Status, [string, string]> = {
  new: ["Новое", "New"],
  learning: ["Изучается", "Learning"],
  due: ["К повторению", "Due"],
  consolidating: ["Закрепляется", "Consolidating"],
  mastered: ["Изучено", "Mastered"],
};

export const ratingLabels: Record<Rating, [string, string]> = {
  again: ["Не помню", "Again"],
  hard: ["Сложно", "Hard"],
  good: ["Хорошо", "Good"],
  easy: ["Легко", "Easy"],
};

export const posLabels: Record<string, [string, string]> = {
  noun: ["Существительное", "Noun"],
  verb: ["Глагол", "Verb"],
  adjective: ["Прилагательное", "Adjective"],
  adverb: ["Наречие", "Adverb"],
  interjection: ["Междометие", "Interjection"],
  conjunction: ["Союз", "Conjunction"],
  particle: ["Частица", "Particle"],
};

export function dayLabel(day: string, language: Language, weekday = false) {
  const format: Intl.DateTimeFormatOptions = weekday
    ? { weekday: "short", timeZone: "UTC" }
    : { day: "numeric", month: "short", timeZone: "UTC" };
  return new Intl.DateTimeFormat(language, format).format(
    new Date(day + "T12:00:00Z"),
  );
}
