export interface NoteDto {
  id: string;
  caseId: string;
  parentNoteId: string | null;
  body: string;
  isClientVisible: boolean;
  isPinned: boolean;
  editedAt: Date | null;
  createdAt: Date;
  author: { id: string; fullName: string };
  canEdit: boolean;
  replies: NoteDto[];
}
