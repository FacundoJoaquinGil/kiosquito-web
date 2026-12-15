export function iniciarPostgres(): Promise<{ url: string; detener: () => void }>;
