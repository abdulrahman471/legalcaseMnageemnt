import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DOCUMENT_CATEGORY_LABELS, DOCUMENT_VISIBILITY_LABELS, UPLOAD_POLICY, type DocumentCategory, type DocumentVisibility } from '@lexflow/shared';
import { FileUp, X } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { FormAlert } from '@/components/common';
import { EnumOptions } from '@/components/domain';
import { EntityPicker } from '@/components/EntityPicker';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/overlays';
import { ApiError, api } from '@/lib/api';
import { cn, formatBytes } from '@/lib/utils';
import { useCasePickerOptions } from '@/features/cases/api';
import { useClientPickerOptions } from '@/features/clients/api';
import type { DocumentDetail, LegalDocument } from './api';

const VISIBILITY_HINT: Record<DocumentVisibility, string> = {
  TEAM: 'Everyone with access to the matter can open it.',
  PRIVATE: 'Only you and members allowed to read private documents.',
  CLIENT_VISIBLE: 'Marked for sharing with the client (client portal is a later release).',
};

/** Client-side pre-check for fast feedback; the server re-validates size, type and file signature. */
function precheck(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!(UPLOAD_POLICY.extensions as readonly string[]).includes(ext)) return `Only ${UPLOAD_POLICY.extensions.join(', ').toUpperCase()} files are accepted.`;
  if (file.size > UPLOAD_POLICY.maxBytes) return `The file is ${formatBytes(file.size)}; the limit is ${formatBytes(UPLOAD_POLICY.maxBytes)}.`;
  if (file.size === 0) return 'The file is empty.';
  return null;
}

export function useInvalidateDocuments() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['documents'] });
    void qc.invalidateQueries({ queryKey: ['cases'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
}

/** Drag-and-drop / browse zone for exactly one file (the server accepts one file per request). */
function FileDropZone({
  file,
  error,
  onPick,
  onClear,
  className,
}: {
  file: File | null;
  error?: string;
  onPick: (f: File | undefined) => void;
  onClear: () => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    onPick(e.dataTransfer.files[0]);
  };
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center',
        dragging ? 'border-primary bg-primary/5' : 'border-border',
        error && 'border-destructive',
        className,
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      {file ? (
        <div className="flex items-center gap-2 text-sm">
          <FileUp className="size-5 text-primary" aria-hidden />
          <span className="font-medium">{file.name}</span>
          <span className="text-muted-foreground">{formatBytes(file.size)}</span>
          <Button variant="ghost" size="icon-sm" aria-label="Remove file" onClick={onClear}>
            <X />
          </Button>
        </div>
      ) : (
        <>
          <FileUp className="size-8 text-muted-foreground" aria-hidden />
          <p className="text-sm">
            Drag a file here or{' '}
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => inputRef.current?.click()}>
              browse
            </button>
          </p>
          <p className="text-xs text-muted-foreground">
            {UPLOAD_POLICY.extensions.join(', ').toUpperCase()} · up to {formatBytes(UPLOAD_POLICY.maxBytes)}
          </p>
        </>
      )}
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        accept={UPLOAD_POLICY.extensions.map((e) => `.${e}`).join(',')}
        aria-label="Choose file"
        onChange={(e) => {
          onPick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function UploadDocumentDialog({ open, onOpenChange, caseId, caseLabel }: { open: boolean; onOpenChange: (o: boolean) => void; caseId?: string; caseLabel?: string }) {
  const invalidate = useInvalidateDocuments();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('OTHER');
  const [visibility, setVisibility] = useState<DocumentVisibility>('TEAM');
  const [link, setLink] = useState<{ caseId: string; caseLabel?: string; clientId: string; clientLabel?: string }>({ caseId: caseId ?? '', caseLabel, clientId: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const reset = () => {
    setFile(null);
    setTitle('');
    setDescription('');
    setCategory('OTHER');
    setVisibility('TEAM');
    setLink({ caseId: caseId ?? '', caseLabel, clientId: '' });
    setErrors({});
    setFormError(null);
  };

  const pick = (f: File | undefined) => {
    if (!f) return;
    const problem = precheck(f);
    setErrors((e) => ({ ...e, file: problem ?? '' }));
    setFile(problem ? null : f);
    if (!problem && !title) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
  };

  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('file', file!);
      if (link.caseId) form.append('caseId', link.caseId);
      else if (link.clientId) form.append('clientId', link.clientId);
      if (title.trim()) form.append('title', title.trim());
      if (description.trim()) form.append('description', description.trim());
      form.append('category', category);
      form.append('visibility', visibility);
      return api.upload<LegalDocument>('/documents', form);
    },
    onSuccess: (d) => {
      invalidate();
      toast.success(`Uploaded “${d.title}”`);
      reset();
      onOpenChange(false);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors);
        setFormError(err.status === 413 || err.status === 415 ? err.message : Object.keys(err.fieldErrors).length ? null : err.message);
      } else setFormError(String(err));
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent title="Upload document" description="Files are stored privately and only downloadable by authorised members — never through a public link." wide>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormAlert message={formError} />
          </div>
          <FileDropZone file={file} error={errors.file} onPick={pick} onClear={() => setFile(null)} className="sm:col-span-2" />
          <Field label="Title" htmlFor="doc-title" error={errors.title} className="sm:col-span-2" hint="Defaults to the file name">
            <Input id="doc-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Matter" htmlFor="doc-case" error={errors.caseId}>
            <EntityPicker
              id="doc-case"
              value={link.caseId}
              selectedLabel={link.caseLabel}
              disabled={!!caseId}
              clearable={!caseId}
              useOptions={useCasePickerOptions}
              placeholder="Choose a matter…"
              onChange={(o) => setLink((l) => ({ ...l, caseId: o?.id ?? '', caseLabel: o?.label, clientId: '' }))}
            />
          </Field>
          <Field label="Or client" htmlFor="doc-client" error={errors.clientId} hint={link.caseId ? 'The matter’s client is linked automatically' : undefined}>
            <EntityPicker
              id="doc-client"
              value={link.clientId}
              selectedLabel={link.clientLabel}
              disabled={!!link.caseId}
              useOptions={useClientPickerOptions}
              placeholder="…or a client"
              onChange={(o) => setLink((l) => ({ ...l, clientId: o?.id ?? '', clientLabel: o?.label }))}
            />
          </Field>
          <Field label="Category" htmlFor="doc-category" error={errors.category}>
            <Select id="doc-category" value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)}>
              <EnumOptions labels={DOCUMENT_CATEGORY_LABELS} />
            </Select>
          </Field>
          <Field label="Visibility" htmlFor="doc-visibility" error={errors.visibility} hint={VISIBILITY_HINT[visibility]}>
            <Select id="doc-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as DocumentVisibility)}>
              <EnumOptions labels={DOCUMENT_VISIBILITY_LABELS} />
            </Select>
          </Field>
          <Field label="Description" htmlFor="doc-description" error={errors.description} className="sm:col-span-2">
            <Textarea id="doc-description" rows={2} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={upload.isPending} disabled={!file || (!link.caseId && !link.clientId)} title={!link.caseId && !link.clientId ? "Link the document to a matter or a client" : undefined} onClick={() => upload.mutate()}>
            Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Upload a new version of an existing document. Earlier versions (and their files) are kept and
 * stay downloadable from the version history; the plain Download button serves the newest one.
 */
export function UploadVersionDialog({ d, open, onOpenChange }: { d: Pick<DocumentDetail, 'id' | 'title' | 'currentVersion'>; open: boolean; onOpenChange: (o: boolean) => void }) {
  const invalidate = useInvalidateDocuments();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const reset = () => {
    setFile(null);
    setFileError('');
    setFormError(null);
  };

  const pick = (f: File | undefined) => {
    if (!f) return;
    const problem = precheck(f);
    setFileError(problem ?? '');
    setFile(problem ? null : f);
  };

  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('file', file!);
      return api.upload<LegalDocument>(`/documents/${d.id}/versions`, form);
    },
    onSuccess: (updated) => {
      invalidate();
      toast.success(`Version ${updated.currentVersion} of “${updated.title}” uploaded`);
      reset();
      onOpenChange(false);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setFileError(err.fieldErrors.file ?? '');
        setFormError(err.message);
      } else setFormError(String(err));
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent
        title="Upload new version"
        description={`This becomes version ${d.currentVersion + 1} of “${d.title}”. Earlier versions stay in the history and remain downloadable.`}
      >
        <div className="flex flex-col gap-4">
          <FormAlert message={formError} />
          <FileDropZone file={file} error={fileError} onPick={pick} onClear={() => setFile(null)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={upload.isPending} disabled={!file} onClick={() => upload.mutate()}>
            Upload version
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { VISIBILITY_HINT };
