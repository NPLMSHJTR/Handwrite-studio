import {createRoot} from 'react-dom/client';
// Self-hosted fonts bundled via Fontsource (no external Google Fonts dependency)
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/long-cang/400.css';
import '@fontsource/ma-shan-zheng/400.css';
import '@fontsource/zcool-kuaile/400.css';
import '@fontsource/zcool-xiaowei/400.css';
import '@fontsource/zhi-mang-xing/400.css';
import '@fontsource/liu-jian-mao-cao/400.css';
import '@fontsource/caveat/500.css';
import '@fontsource/caveat/600.css';
import '@fontsource/dancing-script/500.css';
import '@fontsource/dancing-script/600.css';
import '@fontsource/indie-flower/400.css';
import '@fontsource/kalam/400.css';
import '@fontsource/kalam/700.css';
import '@fontsource/patrick-hand/400.css';
import '@fontsource/shadows-into-light/400.css';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
