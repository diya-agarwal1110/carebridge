export async function downloadProjectZip(): Promise<void> {
  const resp = await fetch('/api/project-zip', {
    method: 'GET',
    cache: 'no-store',
  });
  if (!resp.ok) {
    let errMsg = 'Failed to generate project ZIP file.';
    try {
      const data = await resp.json();
      if (data?.error) errMsg = data.error;
    } catch {
      // Ignore JSON parse failure
    }
    throw new Error(errMsg);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'CareBridge-AI-VSCode.zip';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
