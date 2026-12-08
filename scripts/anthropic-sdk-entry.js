// esbuild entry → public/vendor/anthropic-sdk.js (npm run vendor:anthropic).
// The app has no bundler, so the official SDK is shipped as one classic script that
// exposes the client class as window.AnthropicSDK; claude-ai.js loads it on first use.
import Anthropic from '@anthropic-ai/sdk';

globalThis.AnthropicSDK = Anthropic;
