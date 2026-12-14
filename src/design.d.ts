export type DesignShape = "spiral" | "orb" | "long" | "forked";
export function parseDesign(markdown: string): { shell: DesignShape; tentacle: DesignShape };
