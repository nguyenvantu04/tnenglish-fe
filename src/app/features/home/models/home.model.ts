export interface PracticeStat {
    readonly icon: string; // emoji or short label
    readonly value: string;
    readonly label: string;
    readonly accent: 'flame' | 'time' | 'book' | 'xp';
}

export interface RankingEntry {
    readonly rank: number;
    readonly name: string;
    readonly initial: string;
    readonly metric: string;
    readonly highlight?: boolean;
    readonly medal?: 'gold' | 'silver' | 'bronze' | null;
}

export interface DayPoint {
    readonly day: string; // M T W T F S S
    readonly date: string; // May 21
    readonly minutes: number;
}

export type PracticeTab = 'dictation' | 'shadowing' | 'speaking' | 'vocabulary';
