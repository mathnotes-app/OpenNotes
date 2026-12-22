import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/**
 * Whether the page area should make room for the keyboard. Only typing in the
 * page area itself (a text box, the find bar) needs that. Popovers and dialogs
 * bring up the keyboard in their own window, where resizing the canvas behind
 * them would relayout and redraw a dense page for no visible benefit.
 *
 * Stays on until the keyboard has gone, so finishing an edit lets the page
 * area grow back together with the keyboard instead of jumping ahead of it.
 */
export function useCanvasKeyboardAvoidance(typingInPageArea: boolean): boolean {
  const [avoiding, setAvoiding] = useState(typingInPageArea);
  useEffect(() => {
    if (typingInPageArea) {
      setAvoiding(true);
      return undefined;
    }
    if (!Keyboard.isVisible()) {
      setAvoiding(false);
      return undefined;
    }
    const subscription = Keyboard.addListener('keyboardDidHide', () => setAvoiding(false));
    return () => subscription.remove();
  }, [typingInPageArea]);
  return typingInPageArea || avoiding;
}
