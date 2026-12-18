import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { t } from '../i18n';
import { changeOptions, useNotebookOptions } from './preferences';
import { setAnnotationsHidden, useAnnotationsHidden } from './annotationVisibility';
import { useVoiceNotes } from './VoiceNotes';

export function NotebookTools({ dark, scope, color, isPdf = false }: {
  dark: boolean; scope: string; color: string;
  /** PDF notebooks can hide their annotations to show the clean page. */
  isPdf?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { paper, pull } = useNotebookOptions(dark);
  const annotationsHidden = useAnnotationsHidden(scope, isPdf);
  const ink = dark ? '#fafafa' : '#202124';
  const voice = useVoiceNotes(scope, ink, color, open);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={voice.recording ? 'Recording voice note' : 'Paper, pages and voice notes'}
      style={{ padding: 7 }} onPress={() => setOpen(true)}>
      <Text style={{ color: voice.recording ? '#DC414C' : color, fontSize: 19, fontWeight: '700' }}>{voice.recording ? '●' : '•••'}</Text>
    </Pressable>
    <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#0006', padding: 18 }}>
        <Pressable accessibilityLabel="Close" style={{ position: 'absolute', inset: 0 }} onPress={() => setOpen(false)} />
        <View style={{ width: '100%', maxWidth: 420, maxHeight: '88%', alignSelf: 'center', padding: 22,
          borderRadius: 22, backgroundColor: dark ? '#222226' : 'white' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 20 }}>
            <Text style={{ color: ink, flex: 1, fontSize: 21, fontWeight: '600' }}>Notebook</Text>
            <Pressable hitSlop={10} onPress={() => setOpen(false)}><Text style={{ color }}>Done</Text></Pressable>
          </View>
          <ScrollView>
            {isPdf && <>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                <Text style={{ flex: 1, color: ink, fontWeight: '600' }}>{t.annotations.show}</Text>
                <Switch testID="notebook-show-annotations" accessibilityLabel={t.annotations.show}
                  value={!annotationsHidden} onValueChange={value => setAnnotationsHidden(scope, !value)} />
              </View>
              <Text style={{ color: ink, opacity: 0.72, lineHeight: 19, marginBottom: 22 }}>{t.annotations.detail}</Text>
            </>}
            <Text style={{ color: ink, fontWeight: '600' }}>Paper color</Text>
            <View style={{ flexDirection: 'row', backgroundColor: '#8882', padding: 4, borderRadius: 12, marginVertical: 12 }}>
              {(['auto', 'light', 'dark'] as const).map((value, i) =>
                <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: paper === value }}
                  style={{ flex: 1, borderRadius: 9, paddingVertical: 10, backgroundColor: paper === value ? '#3670CE' : 'transparent' }}
                  onPress={() => changeOptions({ paper: value })}>
                  <Text style={{ color: paper === value ? 'white' : ink, textAlign: 'center' }}>{['Match app', 'White', 'Dark'][i]}</Text>
                </Pressable>)}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 10 }}>
              <Text style={{ flex: 1, color: ink, fontWeight: '600' }}>Pull to add a page</Text>
              <Switch value={pull} onValueChange={value => changeOptions({ pull: value })} />
            </View>
            <Text style={{ color: ink, opacity: 0.72, lineHeight: 19, marginBottom: 22 }}>
              {pull ? 'Drag up past the bottom of the last page and release. Use two fingers when drawing with a finger.' : 'New pages are added automatically.'} These preferences apply to all notebooks.
            </Text>
            {voice.panel}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </>;
}
