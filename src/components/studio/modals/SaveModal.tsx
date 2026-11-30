import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/Controls';
import { useStudio } from '../StudioContext';

export function SaveModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { project, saveProject } = useStudio();
  const asCopy = !!project.id;
  const [name, setName] = useState(project.name);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setName(asCopy ? `${project.name} copy` : project.name);
  }, [open, asCopy, project.name]);

  const submit = async () => {
    setBusy(true);
    const ok = await saveProject({ asNew: true, name });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={asCopy ? 'Save a copy' : 'Save project'}
      description="Projects keep the photo, every setting and a thumbnail in this browser."
      icon={Save}
      width={440}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={Save} loading={busy} onClick={() => void submit()} disabled={!name.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <TextField label="Project name" value={name} onChange={setName} maxLength={80} />
      </form>
    </Modal>
  );
}
