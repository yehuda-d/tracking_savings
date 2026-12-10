import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useCreateList, useDeleteList, useMoveList, useRenameList } from '@/data/lists';
import { toHebrewError } from '@/lib/errors';
import type { SavingList } from '@/lib/types';
import { row } from '@/theme/rtl';
import { colors, radius, space } from '@/theme/tokens';

import { AppText } from './AppText';
import { Button } from './Button';
import { TextField } from './TextField';

export type ListDialogTarget = 'new' | { list: SavingList; isFirst: boolean; isLast: boolean };

export interface ListDialogProps {
  /** null = closed. */
  target: ListDialogTarget | null;
  onClose: () => void;
}

/** Creates a list, or shows the actions for an existing one (rename, move, delete). */
export function ListDialog({ target, onClose }: ListDialogProps) {
  const create = useCreateList();
  const rename = useRenameList();
  const remove = useDeleteList();
  const move = useMoveList();
  const actions = [create, rename, remove, move];
  const pending = actions.some((a) => a.isPending);
  const error = actions.find((a) => a.error)?.error;

  const done = () => {
    actions.forEach((a) => a.reset());
    onClose();
  };
  const close = () => {
    if (!pending) done();
  };
  const options = { onSuccess: done };

  return (
    <Modal visible={target !== null} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="סגירה">
          <Pressable style={styles.box} onPress={() => {}}>
            {/* Mounted only while open, so every opening starts clean. */}
            {target ? (
              <Content
                target={target}
                pending={pending}
                error={error ? toHebrewError(error) : null}
                onSaveName={(name) =>
                  target === 'new' ? create.mutate(name, options) : rename.mutate({ id: target.list.id, name }, options)
                }
                onMove={(id, up) => move.mutate({ id, up }, options)}
                onDelete={(id) => remove.mutate(id, options)}
                onClose={close}
              />
            ) : null}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface ContentProps {
  target: ListDialogTarget;
  pending: boolean;
  error: string | null;
  onSaveName: (name: string) => void;
  onMove: (id: string, up: boolean) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

function Content({ target, pending, error, onSaveName, onMove, onDelete, onClose }: ContentProps) {
  const [mode, setMode] = useState<'menu' | 'name' | 'delete'>(target === 'new' ? 'name' : 'menu');
  const [name, setName] = useState(target === 'new' ? '' : target.list.name);
  const [nameError, setNameError] = useState<string>();
  const errorText = error ? <AppText color={colors.negative}>{error}</AppText> : null;

  if (target === 'new' || mode === 'name') {
    const save = () => {
      if (pending) return;
      if (name.trim()) onSaveName(name);
      else setNameError('נא לכתוב שם לרשימה');
    };
    return (
      <>
        <AppText size="lg" weight="bold">
          {target === 'new' ? 'רשימה חדשה' : 'שינוי שם'}
        </AppText>
        <TextField
          label="שם הרשימה"
          value={name}
          onChangeText={setName}
          placeholder="למשל: ילדים, דירה"
          maxLength={40}
          autoFocus
          error={nameError}
          onSubmitEditing={save}
        />
        {errorText}
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button title="שמירה" loading={pending} onPress={save} />
          </View>
          <View style={styles.flex}>
            <Button title="ביטול" variant="ghost" disabled={pending} onPress={onClose} />
          </View>
        </View>
      </>
    );
  }

  const { list, isFirst, isLast } = target;
  if (mode === 'delete') {
    return (
      <>
        <AppText size="lg" weight="bold">
          {`למחוק את הרשימה ״${list.name}״?`}
        </AppText>
        <AppText color={colors.textMuted}>החסכונות שבה לא יימחקו. הם יעברו ל״בלי רשימה״.</AppText>
        {errorText}
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button title="מחיקה" variant="danger" loading={pending} onPress={() => onDelete(list.id)} />
          </View>
          <View style={styles.flex}>
            <Button title="ביטול" variant="ghost" disabled={pending} onPress={onClose} />
          </View>
        </View>
      </>
    );
  }

  return (
    <>
      <AppText size="lg" weight="bold">
        {list.name}
      </AppText>
      {errorText}
      <Button
        title="שינוי שם"
        icon="pencil-outline"
        variant="secondary"
        disabled={pending}
        onPress={() => setMode('name')}
      />
      {isFirst ? null : (
        <Button
          title="הזזה למעלה"
          icon="arrow-up"
          variant="secondary"
          disabled={pending}
          onPress={() => onMove(list.id, true)}
        />
      )}
      {isLast ? null : (
        <Button
          title="הזזה למטה"
          icon="arrow-down"
          variant="secondary"
          disabled={pending}
          onPress={() => onMove(list.id, false)}
        />
      )}
      <Button
        title="מחיקת הרשימה"
        icon="trash-can-outline"
        variant="danger"
        disabled={pending}
        onPress={() => setMode('delete')}
      />
      <Button title="סגירה" variant="ghost" disabled={pending} onPress={onClose} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: space(6) },
  box: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space(5), gap: space(3) },
  actions: { flexDirection: row, gap: space(2), marginTop: space(2) },
});
