import { defineConfig, devices } from '@playwright/test';
export default defineConfig({ testDir: '/home/yeamft/Development/Work/SPX_Board/e2e', outputDir: '/tmp/claude-1000/s/872717758841/scratchpad/devout', timeout: 60000, workers: 1,
  use: { ...devices['Desktop Chrome'], channel: 'chrome', launchOptions: { args: ['--use-angle=vulkan','--enable-features=Vulkan','--enable-unsafe-webgpu','--ignore-gpu-blocklist'], ignoreDefaultArgs: ['--disable-gpu','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader'] }, baseURL: 'http://localhost:5173', viewport: { width: 1280, height: 800 } } });
