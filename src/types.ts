export type Button = 'dont-know' | 'hard' | 'know';

export interface CardState {
  box: number;
  due: string;
  last: string;
  reviews: number;
}

export interface Progress {
  version: 1;
  updatedAt: string;
  cards: Record<string, CardState>;
}

export interface Topic {
  id: string;
  title: string;
}

export interface Card {
  id: string;
  topic: string;
  question: string;
  answer: string;
}

export interface CardsFile {
  version: 1;
  topics: Topic[];
  cards: Card[];
}
