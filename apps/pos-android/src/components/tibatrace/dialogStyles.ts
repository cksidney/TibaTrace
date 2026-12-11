import { fontSize, spacing, surface, text } from '@dawatrace/shared/design-system/index.js';
import { StyleSheet } from 'react-native';

export const dialogStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
    backgroundColor: 'rgba(5, 18, 42, 0.62)',
  },
  card: {
    width: '100%',
    maxWidth: 600,
    maxHeight: '100%',
    flexShrink: 1,
    gap: spacing.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: surface.border,
    borderRadius: 14,
    backgroundColor: surface.raised,
    elevation: 8,
  },
  title: { color: text.primary, fontSize: fontSize.sectionTitle, fontWeight: '700' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: spacing.sm, paddingVertical: spacing.xs },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: surface.border,
  },
  button: { minHeight: 44, maxWidth: '100%', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
});
