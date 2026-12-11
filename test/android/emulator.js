// Boots the Android emulator the tests run on, creating it the first time, and
// stops it afterwards. A phone or emulator already attached is used as it is.
// Needs ANDROID_HOME (an SDK with the image below) and JAVA_HOME (for avdmanager).

import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const AVD = 'tally-qa';
const IMAGE = 'system-images;android-36;google_apis;x86_64';
const BOOT_SECONDS = 240;

function sdk() {
  const home = process.env.ANDROID_HOME;
  if (!home) throw new Error('Set ANDROID_HOME to an Android SDK to run the Android tests.');
  return home;
}

const tool = (path) => join(sdk(), path);
const adb = (...args) => execFileSync(tool('platform-tools/adb'), args, { encoding: 'utf8' });
const attached = () => adb('devices').split('\n').slice(1).some((line) => line.endsWith('\tdevice'));

function createAvd() {
  if (existsSync(join(homedir(), '.android/avd', `${AVD}.ini`))) return;
  const avdmanager = tool('cmdline-tools/latest/bin/avdmanager');
  execFileSync(avdmanager, ['create', 'avd', '-n', AVD, '-k', IMAGE, '-d', 'pixel_7'], { input: 'no\n' });
}

function boot() {
  const args = ['-avd', AVD, '-no-window', '-no-audio', '-no-snapshot', '-no-boot-anim', '-gpu', 'swiftshader_indirect'];
  const emulator = spawn(tool('emulator/emulator'), args, { stdio: 'ignore' });
  const wait = `while [ -z "$(getprop sys.boot_completed)" ]; do sleep 2; done`;
  execFileSync('timeout', [`${BOOT_SECONDS}`, tool('platform-tools/adb'), 'wait-for-device', 'shell', wait]);
  return emulator;
}

export default function setup() {
  if (attached()) return undefined;
  createAvd();
  const emulator = boot();
  return () => {
    adb('emu', 'kill');
    emulator.unref();
  };
}
