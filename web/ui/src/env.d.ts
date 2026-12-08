// Iminovart components check process.env.NODE_ENV (a Next.js habit); Vite replaces it at build time.
declare const process: { env: { NODE_ENV?: string } };
