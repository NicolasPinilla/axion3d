// the brand's two faces, shared by the landing and the viewer
import '@fontsource/michroma/400.css';
import '@fontsource-variable/montserrat/index.css';
import './style.css';
import { APP_NAME } from './config.js';
import { startApp } from './ui/app.js';

document.title = APP_NAME;
const root = document.getElementById('app');
if (root) startApp(root);
