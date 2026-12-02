import { Text, TextInput } from 'react-native';
import { registerRootComponent } from 'expo';

import App from './App';

// Adapt gently to device font size while preventing oversized system font settings from breaking UI
const applyFontScalingGuard = (Component: any, maxMultiplier: number) => {
    if (!Component) return;
    Component.defaultProps = Component.defaultProps || {};
    Component.defaultProps.allowFontScaling = true;
    Component.defaultProps.maxFontSizeMultiplier = maxMultiplier;
};

applyFontScalingGuard(Text, 1.15);
applyFontScalingGuard(TextInput, 1.15);

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
