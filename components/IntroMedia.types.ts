export type IntroMediaHandle = { play: (sound: boolean) => void; stop: () => void };
export type IntroMediaProps = { onFinish: () => void; onError: () => void; source: number };
