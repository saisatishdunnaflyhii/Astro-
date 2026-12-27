import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { EditorProvider } from './lib/editor';
import { LayoutProvider } from './lib/layout';
import { WorkspaceProvider } from './lib/workspace';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WorkspaceProvider>
      <EditorProvider>
        <LayoutProvider>
          <App />
        </LayoutProvider>
      </EditorProvider>
    </WorkspaceProvider>
  </StrictMode>,
);
