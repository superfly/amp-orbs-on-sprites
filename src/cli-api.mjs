import { execFile } from 'node:child_process';
import { SpritesAPI, ProviderError, SPRITES_API_VERSION } from './api.mjs';

// Sends Sprites API requests through `fly sprites api` (flyctl v0.5.34+), which
// authenticates with the Fly.io login and adds the token outside our process.
export function cliFetch(config, execute = execFile) {
  return async (url, options) => {
    const target = new URL(url);
    if (target.origin !== 'https://api.sprites.dev' || !target.pathname.startsWith('/v1/')) {
      throw new ProviderError('Invalid Sprites API destination');
    }
    const timeout = options.timeout ?? 45_000;
    const args = ['sprites', 'api', '-o', config.org, target.pathname + target.search, '--',
      '--silent', '--show-error', '--max-time', String(Math.ceil(timeout / 1000) - 5), '--connect-timeout', '10',
      '--request', options.method, '--header', 'Content-Type: application/json',
      '--header', `Sprites-Api-Version: ${options.headers?.['Sprites-Api-Version'] || SPRITES_API_VERSION}`,
      '--write-out', '\n__FLY_AMP_HTTP__%{http_code} %{content_type}'];
    if (options.body !== undefined) args.push('--data-binary', '@-');
    const env = { PATH: process.env.PATH, HOME: process.env.HOME };
    const output = await new Promise((accept, reject) => {
      const child = execute(config.flyBin, args, {
        env, signal: options.signal, timeout, killSignal: 'SIGKILL', maxBuffer: 2 * 1024 * 1024,
      }, (error, stdout) => error ? reject(new ProviderError('Authenticated flyctl Sprites request failed')) : accept(stdout));
      child.stdin.on('error', () => {});
      child.stdin.end(options.body);
    });
    const marker = output.lastIndexOf('\n__FLY_AMP_HTTP__');
    if (marker < 0) throw new ProviderError('Missing flyctl Sprites response status');
    const trailer = output.slice(marker + '\n__FLY_AMP_HTTP__'.length);
    const match = /^(\d{3}) (.*)$/.exec(trailer);
    if (!match || Number(match[1]) < 200) throw new ProviderError('Invalid flyctl Sprites response status');
    const status = Number(match[1]);
    return new Response([204, 205, 304].includes(status) ? null : output.slice(0, marker), {
      status, headers: { 'content-type': match[2] },
    });
  };
}

export class SpritesCLIAPI extends SpritesAPI {
  constructor(config, signal) { super('', signal, cliFetch(config)); }
}
