import { App } from './app.js';

const app = new App();
window.__app = app; // 调试 / 自动化测试入口
app.init();
