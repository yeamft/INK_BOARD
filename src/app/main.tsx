import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { domAnimation, LazyMotion, MotionConfig } from 'framer-motion';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TooltipProvider } from '@/components/ui/tooltip';
import { startCloud } from '@/services/cloud/runtime';
import { queryClient } from '@/services/repository';
import { installTheme } from '@/services/theme';
import { router } from './router';
import './styles.css';

installTheme();
void startCloud();
if (new URLSearchParams(location.search).has('debug')) sessionStorage.setItem('inkflow:debug', '1');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LazyMotion features={domAnimation} strict>
        <MotionConfig reducedMotion="user">
          <TooltipProvider delayDuration={450} skipDelayDuration={200}>
            <RouterProvider router={router} />
          </TooltipProvider>
        </MotionConfig>
      </LazyMotion>
    </QueryClientProvider>
  </StrictMode>,
);
