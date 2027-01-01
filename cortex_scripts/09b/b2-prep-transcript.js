const ctx = $('B2_Guard_And_Reattach').first().json;
const transcript = String($input.first().json.text || '').trim();
const bin = await this.helpers.prepareBinaryData(
  Buffer.from(transcript, 'utf8'),
  'transcription.txt',
  'text/plain; charset=utf-8'
);
return [{ json: { ...ctx, transcript }, binary: { data: bin } }];