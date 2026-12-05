import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/chat.css';

const root = document.getElementById('root');
if (!root) throw new Error('The chat page is missing its root element.');
createRoot(root).render(<App />);
