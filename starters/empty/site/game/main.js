import { ArteryBootLoader } from '../src/artery-loader.js';

const boot = ArteryBootLoader.attach({ title: document.title, brandBasePath: './assets/brand', engineLabel: 'Made with Artery' });
// Load your game here and report progress: boot.setProgress(0.5, 'Loading models');
await boot.finish('Ready');
