import { NativeModules, Platform } from 'react-native';

type InputDevicesModuleType = { hasStylus?: boolean };

const module = Platform.OS === 'android'
  ? NativeModules.InputDevicesModule as InputDevicesModuleType | undefined
  : undefined;

/** Android: whether a stylus digitizer (S Pen, USI) was present at launch. */
export const androidHasStylus = module?.hasStylus === true;
