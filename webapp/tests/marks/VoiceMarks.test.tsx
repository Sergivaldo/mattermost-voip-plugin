import React from 'react';
import {act, cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {fetchMarks, saveMarks} from '../../src/api/marksApi';
import VoiceAudioPlayer from '../../src/components/VoiceAudioPlayer';
import {refreshMarks} from '../../src/marks/marksStore';
import type {VoiceMark} from '../../src/marks/VoiceMark';

vi.mock('../../src/api/marksApi', () => ({fetchMarks: vi.fn(), saveMarks: vi.fn()}));
const fetchMarksMock = vi.mocked(fetchMarks);
const saveMarksMock = vi.mocked(saveMarks);

let postId: string;
let nextPost = 0;
const play = vi.fn(async () => undefined);
const pause = vi.fn();

async function openPanel(marks: VoiceMark[], currentSeconds = 104): Promise<HTMLElement> {
  fetchMarksMock.mockResolvedValue({[postId]: marks});
  render(<VoiceAudioPlayer src="/file" ariaLabel="Áudio" storedDuration={180} postId={postId} />);
  await waitFor(() => expect(fetchMarksMock).toHaveBeenCalled());
  const audio = screen.getByLabelText('Áudio') as HTMLAudioElement;
  audio.currentTime = currentSeconds;
  fireEvent.timeUpdate(audio);
  fireEvent.click(screen.getByRole('button', {name: 'Mais opções do áudio'}));
  await screen.findByText(`${marks.length} de 5`);
  fireEvent.click(screen.getByRole('menuitem', {name: /Marcações/}));
  return screen.getByRole('dialog', {name: 'Marcações do áudio'});
}

function typeName(name: string): void {
  fireEvent.change(screen.getByRole('textbox', {name: 'Nome da marcação'}), {target: {value: name}});
}

describe('voice marks', () => {
  beforeEach(() => {
    // Marks stay loaded while the page is open, so each test uses its own audio.
    postId = `post-${nextPost++}`;
    saveMarksMock.mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause);
  });

  afterEach(cleanup);

  it('marks the current moment and shows it in the list and over the waveform', async () => {
    const panel = await openPanel([{seconds: 151, name: 'Quem aprova'}]);
    fireEvent.click(within(panel).getByRole('button', {name: 'Marcar trecho 01:44'}));
    expect(pause).toHaveBeenCalled();
    expect((screen.getByRole('button', {name: 'Salvar'}) as HTMLButtonElement).disabled).toBe(true);
    typeName('  Prazo de entrega ');
    fireEvent.click(screen.getByRole('button', {name: 'Salvar'}));

    await waitFor(() => expect(within(panel).getByText('Prazo de entrega')).toBeTruthy());
    expect(saveMarksMock).toHaveBeenCalledWith(postId, [{seconds: 104, name: 'Prazo de entrega'}, {seconds: 151, name: 'Quem aprova'}]);
    expect(within(panel).getByText('2 de 5')).toBeTruthy();
    expect(within(panel).getByText('Este trecho já está marcado')).toBeTruthy();
    const pin = document.querySelector('.MattermostVoiceMessages-pins button') as HTMLElement;
    expect(pin.dataset.tooltip).toBe('01:44 · Prazo de entrega');
    expect(parseFloat(pin.style.left)).toBeCloseTo(57.8, 1);
  });

  it('limits the name to 50 characters', async () => {
    const panel = await openPanel([]);
    fireEvent.click(within(panel).getByRole('button', {name: /Marcar trecho/}));
    typeName('😀'.repeat(60));
    expect(screen.getByText('50/50')).toBeTruthy();
  });

  it('plays, renames and deletes a mark', async () => {
    const panel = await openPanel([{seconds: 38, name: 'Valor'}], 10);
    fireEvent.click(within(panel).getByRole('button', {name: '00:38Valor'}));
    expect((screen.getByLabelText('Áudio') as HTMLAudioElement).currentTime).toBe(38);
    expect(play).toHaveBeenCalled();

    fireEvent.click(within(panel).getByRole('button', {name: 'Renomear Valor'}));
    typeName('Valor do contrato');
    fireEvent.click(screen.getByRole('button', {name: 'Salvar'}));
    await within(panel).findByText('Valor do contrato');
    expect(saveMarksMock).toHaveBeenLastCalledWith(postId, [{seconds: 38, name: 'Valor do contrato'}]);

    fireEvent.click(within(panel).getByRole('button', {name: 'Apagar Valor do contrato'}));
    await within(panel).findByText('0 de 5');
    expect(saveMarksMock).toHaveBeenLastCalledWith(postId, []);
  });

  it('explains why the moment cannot be marked', async () => {
    const full = [1, 2, 3, 4, 5].map((seconds) => ({seconds, name: `Marca ${seconds}`}));
    const panel = await openPanel(full);
    expect((within(panel).getByRole('button', {name: /Marcar trecho/}) as HTMLButtonElement).disabled).toBe(true);
    expect(within(panel).getByText(/Limite de 5 marcações/)).toBeTruthy();
    cleanup();

    postId = `post-${nextPost++}`;
    expect(within(await openPanel([], 0)).getByText('Pause no trecho que quer marcar')).toBeTruthy();
  });

  it('keeps the typed name when saving fails', async () => {
    saveMarksMock.mockRejectedValueOnce(new Error('offline'));
    const panel = await openPanel([]);
    fireEvent.click(within(panel).getByRole('button', {name: /Marcar trecho/}));
    typeName('Prazo');
    fireEvent.click(screen.getByRole('button', {name: 'Salvar'}));

    expect((await within(panel).findByRole('alert')).textContent).toContain('Não foi possível salvar');
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Prazo');
    expect(within(panel).getByText('0 de 5')).toBeTruthy();
  });

  it('cancels the name with Escape before closing the panel', async () => {
    const panel = await openPanel([]);
    fireEvent.click(within(panel).getByRole('button', {name: /Marcar trecho/}));
    fireEvent.keyDown(screen.getByRole('textbox'), {key: 'Escape'});
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.keyDown(panel, {key: 'Escape'});
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('loads the marks of the audios on screen in one request and again when they change elsewhere', async () => {
    const other = `post-${nextPost++}`;
    fetchMarksMock.mockResolvedValue({});
    render(<>{[postId, other].map((id) => <VoiceAudioPlayer key={id} src="/file" ariaLabel={id} storedDuration={180} postId={id} />)}</>);
    await waitFor(() => expect(fetchMarksMock).toHaveBeenCalledOnce());
    expect(fetchMarksMock).toHaveBeenCalledWith([postId, other]);

    await act(async () => { await Promise.resolve(); });
    fetchMarksMock.mockResolvedValue({[other]: [{seconds: 9, name: 'De outra aba'}]});
    act(() => { refreshMarks(other); refreshMarks('not-loaded'); });
    await waitFor(() => expect(document.querySelector('[data-tooltip="00:09 · De outra aba"]')).toBeTruthy());
    expect(fetchMarksMock).toHaveBeenLastCalledWith([other]);
  });

  it('has no marks where the audio is only quoted or previewed', () => {
    render(<VoiceAudioPlayer src="/file" ariaLabel="Citado" storedDuration={180} />);
    fireEvent.click(screen.getByRole('button', {name: 'Mais opções do áudio'}));
    expect(screen.queryByRole('menuitem', {name: /Marcações/})).toBeNull();
    expect(fetchMarksMock).not.toHaveBeenCalled();
  });
});
