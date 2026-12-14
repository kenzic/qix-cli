export interface MakeLaunchOptions {
  scriptName: string;
  prompt: string;
  request: string;
  cwd: string;
}

export interface MakeProvider {
  id: string;
  description: string;
  launch: (options: MakeLaunchOptions) => Promise<number>;
}
