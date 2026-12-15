import { defineConfig } from 'vite';
export default defineConfig({ base: process.env.BASE ?? './', worker: { format: 'es' }, build: { target: 'es2022' } });
