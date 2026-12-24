/** Entry point of the page: hands the real modules to the game. Tools use `boot` with stand-ins instead. */
import { boot, type Modules } from './game';
import { createAudio } from './audio';
import { createCharacters } from './characters';
import { createCinematic, createPreview, createRender, detectQuality, QUALITY } from './render';
import { createVfx } from './render/vfx';
import { createUi, defaultUiState, showFatalError } from './ui';
import { createWorld } from './world';
import { createNet } from './net';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!, root = document.querySelector<HTMLElement>('#app')!;
const modules: Modules = { createAudio, createCharacters, createCinematic, createPreview, createRender, detectQuality, QUALITY, createVfx, createUi, defaultUiState, showFatalError, createWorld, createNet };
void boot(canvas, root, modules);
