import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LOCATION_TYPES, locationIcon, locationLabel } from '@/lib/locationTypes';
import { todayLocalISO } from '@/lib/dates';
import { estimateFieldsToSave, parseAnnualPct } from '@/lib/estimate';
import { fundFieldsToSave } from '@/lib/fundYield';
import { agorotToInput } from '@/lib/money';
import { inOrder } from '@/lib/savingLists';
import type { LocationType, SavingInput, SavingList, SavingWithBalance } from '@/lib/types';
import { validateSavingForm } from '@/lib/validation';
import { row } from '@/theme/rtl';
import { colors, radius, space } from '@/theme/tokens';

import { AppText } from './AppText';
import { Button } from './Button';
import { Chip } from './Chip';
import { DateField } from './DateField';
import { FundPicker, type PickedFund } from './FundPicker';
import { TextField } from './TextField';

export type SavingFormValue = SavingInput & { openingAgorot?: number };

export interface SavingFormProps {
  mode: 'create' | 'edit';
  initial?: SavingWithBalance;
  lists?: SavingList[];
  /** Preselected list for a new saving. */
  initialListId?: string;
  submitting: boolean;
  serverError?: string | null;
  onSubmit: (value: SavingFormValue) => void;
}

export function SavingForm({
  mode,
  initial: latest,
  lists = [],
  initialListId,
  submitting,
  serverError,
  onSubmit,
}: SavingFormProps) {
  // The saving as it was when the form opened. `latest` follows the server, so comparing the
  // fields to it would mistake the partner's change for ours and undo it.
  const [initial] = useState(latest);
  const [purpose, setPurpose] = useState(initial?.purpose ?? '');
  const [locationType, setLocationType] = useState<LocationType | null>(initial?.location_type ?? null);
  const [institution, setInstitution] = useState(initial?.institution ?? '');
  const [opening, setOpening] = useState('');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [hasGoal, setHasGoal] = useState(initial?.goal_agorot != null);
  const [goal, setGoal] = useState(initial?.goal_agorot != null ? agorotToInput(initial.goal_agorot) : '');
  const [goalDate, setGoalDate] = useState(initial?.goal_date ?? '');
  const [fund, setFund] = useState<{ id: number; name: string; syncedThrough: number | null } | null>(
    initial?.fund_id
      ? { id: initial.fund_id, name: initial.fund_name ?? '', syncedThrough: initial.fund_synced_through ?? null }
      : null,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const canLinkFund = locationType === 'provident_fund' || locationType === 'study_fund';
  const [pickedListId, setListId] = useState<string | null>(initial?.list_id ?? initialListId ?? null);
  // A list deleted meanwhile (by the partner) simply isn't selected any more. While the lists
  // are still loading (empty), keep the saving where it is.
  const listId =
    pickedListId === null || lists.length === 0 || lists.some((l) => l.id === pickedListId) ? pickedListId : null;
  const [annualPct, setAnnualPct] = useState(initial?.est_annual_pct != null ? String(initial.est_annual_pct) : '');
  const canEstimate = locationType === 'money_market_fund';
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit() {
    const result = validateSavingForm({
      purpose,
      locationType,
      institution,
      notes,
      goalInput: hasGoal ? goal : '',
      goalDateInput: hasGoal ? goalDate : '',
      ...(mode === 'create' ? { openingInput: opening } : {}),
    });
    const rate = parseAnnualPct(canEstimate ? annualPct : '');
    if (!result.ok || !rate.ok) {
      setErrors({ ...(result.ok ? {} : result.errors), ...(rate.ok ? {} : { annualPct: rate.error }) });
      return;
    }
    setErrors({});
    // Official returns exist only for provident/study funds; other types are unlinked.
    onSubmit({
      ...result.value,
      ...(listId === (initial?.list_id ?? null) ? {} : { list_id: listId }),
      ...fundFieldsToSave(initial?.fund_id ?? null, fund, canLinkFund),
      ...estimateFieldsToSave(
        initial?.est_annual_pct != null && initial.est_from
          ? { pct: initial.est_annual_pct, from: initial.est_from }
          : null,
        rate.pct,
        canEstimate,
        todayLocalISO(),
      ),
    });
  }

  return (
    <View style={styles.form}>
      <TextField
        label="למה החיסכון?"
        value={purpose}
        onChangeText={setPurpose}
        placeholder="למשל: דירה, חופשה, קרן חירום"
        maxLength={80}
        error={errors.purpose}
      />

      <View style={styles.group}>
        <AppText size="sm" weight="medium" color={colors.textMuted}>
          איפה הכסף שמור?
        </AppText>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {LOCATION_TYPES.map((t) => (
            <Chip
              key={t}
              label={locationLabel(t)}
              icon={locationIcon(t)}
              selected={locationType === t}
              onPress={() => setLocationType(t)}
            />
          ))}
        </View>
        {errors.locationType ? (
          <AppText size="sm" color={colors.negative}>
            {errors.locationType}
          </AppText>
        ) : null}
      </View>

      <TextField
        label="שם הבנק / הקרן"
        value={institution}
        onChangeText={setInstitution}
        placeholder="למשל: לאומי, מגדל קרן כספית שקלית"
        maxLength={80}
        error={errors.institution}
      />

      {lists.length > 0 ? (
        <View style={styles.group}>
          <AppText size="sm" weight="medium" color={colors.textMuted}>
            באיזו רשימה?
          </AppText>
          <View style={styles.chips} accessibilityRole="radiogroup">
            <Chip label="בלי רשימה" selected={listId === null} onPress={() => setListId(null)} />
            {inOrder(lists).map((l) => (
              <Chip key={l.id} label={l.name} selected={listId === l.id} onPress={() => setListId(l.id)} />
            ))}
          </View>
        </View>
      ) : null}

      {mode === 'create' ? (
        <TextField
          label="כמה יש בו כרגע? (₪)"
          value={opening}
          onChangeText={setOpening}
          keyboardType="decimal-pad"
          placeholder="0"
          large
          error={errors.opening}
        />
      ) : null}

      <TextField
        label="הערה (לא חובה)"
        value={notes}
        onChangeText={setNotes}
        maxLength={500}
        multiline
        placeholder="למשל: ריבית קבועה עד 2027"
      />

      {canLinkFund ? (
        <View style={styles.goalBox}>
          <AppText weight="bold">קישור לקרן (לא חובה)</AppText>
          {fund ? (
            <>
              <AppText>{fund.name}</AppText>
              <AppText size="xs" color={colors.textMuted}>
                {`מס׳ קופה ${fund.id} · האפליקציה תציע לעדכן את השווי כשתתפרסם תשואה חודשית חדשה`}
              </AppText>
              <View style={styles.goalHeader}>
                <Button title="החלפת קרן" variant="ghost" compact onPress={() => setPickerOpen(true)} />
                <Button title="הסרת קישור" variant="ghost" compact onPress={() => setFund(null)} />
              </View>
            </>
          ) : (
            <>
              <AppText size="sm" color={colors.textMuted}>
                מקשרים את החיסכון לקרן, והאפליקציה תציע לעדכן את השווי לפי התשואה הרשמית שמתפרסמת כל חודש.
              </AppText>
              <Button title="קישור לקרן" icon="link-variant" variant="secondary" onPress={() => setPickerOpen(true)} />
            </>
          )}
        </View>
      ) : null}
      <FundPicker
        visible={pickerOpen}
        initialQuery={fund ? '' : institution}
        onClose={() => setPickerOpen(false)}
        onPick={(p: PickedFund) => {
          // The value entered now is assumed to include every month published so far.
          setFund({ id: p.fundId, name: p.name, syncedThrough: p.period });
          setPickerOpen(false);
        }}
      />

      {canEstimate ? (
        <View style={styles.goalBox}>
          <AppText weight="bold">הערכת שווי אוטומטית (לא חובה)</AppText>
          <AppText size="sm" color={colors.textMuted}>
            מזינים כמה הקרן מרוויחה בערך בשנה, ופעם בחודש האפליקציה תציע שווי מעודכן לאישור. החישוב מתחיל מהיום שבו
            מפעילים את ההערכה, אז כדאי לוודא שהסכום בחיסכון מעודכן.
          </AppText>
          <TextField
            label="תשואה שנתית משוערת (%)"
            value={annualPct}
            onChangeText={setAnnualPct}
            keyboardType="decimal-pad"
            placeholder="ריק = בלי הערכה"
            maxLength={6}
            error={errors.annualPct}
          />
        </View>
      ) : null}

      {hasGoal ? (
        <View style={styles.goalBox}>
          <View style={styles.goalHeader}>
            <AppText weight="bold">יעד</AppText>
            <Button
              title="הסרת יעד"
              variant="ghost"
              compact
              onPress={() => {
                setHasGoal(false);
                setGoal('');
                setGoalDate('');
              }}
            />
          </View>
          <TextField
            label="סכום היעד (₪)"
            value={goal}
            onChangeText={setGoal}
            keyboardType="decimal-pad"
            placeholder="למשל: 400,000"
            error={errors.goal}
          />
          <DateField
            label="עד מתי? (לא חובה)"
            value={goalDate}
            onChange={setGoalDate}
            minimumDate={new Date()}
            placeholder="בלי תאריך"
            error={errors.goalDate}
          />
          {goalDate ? <Button title="בלי תאריך" variant="ghost" compact onPress={() => setGoalDate('')} /> : null}
        </View>
      ) : (
        <Button
          title="הוספת יעד (לא חובה)"
          icon="flag-checkered"
          variant="secondary"
          onPress={() => setHasGoal(true)}
        />
      )}

      {serverError ? <AppText color={colors.negative}>{serverError}</AppText> : null}

      <Button title={mode === 'create' ? 'שמירת החיסכון' : 'שמירת שינויים'} onPress={submit} loading={submitting} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space(5) },
  group: { gap: space(2) },
  chips: { flexDirection: row, flexWrap: 'wrap', gap: space(2) },
  goalBox: {
    gap: space(3),
    padding: space(4),
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  goalHeader: { flexDirection: row, justifyContent: 'space-between', alignItems: 'center' },
});
