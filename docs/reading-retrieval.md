# Testing semantic retrieval in Before You Agree

A customer asks whether their mobile wallet can be frozen. A clause about suspending a partner's access to an onboarding portal may rank highly. SilentDiff checks what the clause covers before ranking. If no suitable passage remains, the answer service makes no model call for that scope.

## How the reader uses the database

The existing collection path supplies the current document versions. For a fresh pasted link, a missing passage can trigger one topic search. The reader checks the public library first. Context receives the publisher domain and a fixed search phrase. Search results help locate a document and never supply its evidence. The reader allows up to three pages total and stops adding search results once it finds a candidate. Selected catalogue documents and saved readings retain their original scope. A help article can contribute to this reading without qualifying for the shared monitoring library.

With the encoder enabled, when every document carries the same country code, the reader can label an answer with that country even if the visitor did not specify one. A requested country takes precedence. When the reader asks about closing an account, a clause giving the company the right to suspend it cannot by itself establish a customer right to close it.
A reading never creates a personal subscription. SilentDiff keeps the URL, version, content digest and UTF-16 offsets together when it selects each excerpt. It checks the original text again after joining wrapped lines. Product and country checks run before translation. These checks rely on language patterns and can miss an applicable clause.

The optional encoder computes multilingual E5 vectors locally. PostgreSQL compares them by cosine distance inside one parameterized query over at most 256 eligible passages. The reader takes at most five. The worker caches up to 8,192 passage vectors by text digest in memory and does not cache the query. The database does not persist this vector batch. The existing full-text library index remains in place. No HydraDB service is required.

For French requests with candidates, Bedrock translates the search question once. The answer still uses the original question. Translation errors leave ranking in the original language. If the encoder or pgvector fails, the reader keeps the first scoped candidates. Bedrock may retry an invalid response format once per region. An explicit empty object means abstention. After local checks, a separate call to the same model reviews a draft against its citations. Missing approval or insufficient quota suppresses the draft. This check can miss errors.

Each model request consumes an atomic reservation against the existing UTC daily limit. A French question covering two regions can use up to seven reservations including retries. A failed request can consume a reservation. Analytics count these calls separately from the number of explanations shown.

## Local setup

Use PostgreSQL with the vector extension installed. On the target test database, run `CREATE EXTENSION IF NOT EXISTS vector;` once with a role permitted to install extensions. The normal application migration does not require this extension.

Use Python 3.11 or later with a private runtime directory. The following versions were tested on Python 3.13. Download the pinned model during setup. The worker verifies both SHA-256 digests at startup and requires no network connection.

```sh
umask 077
base="$HOME/.cache/silentdiff-e5"
mkdir -p "$base"
python3 -m venv "$base/env"
"$base/env/bin/pip" install numpy==2.5.3 onnxruntime==1.30.0 tokenizers==0.23.2 huggingface-hub==1.31.0
"$base/env/bin/python" -c 'from huggingface_hub import snapshot_download
import sys
snapshot_download("Xenova/multilingual-e5-small",revision="761b726dd34fb83930e26aab4e9ac3899aa1fa78",allow_patterns=["tokenizer.json","onnx/model_quantized.onnx"],token=False,local_dir=sys.argv[1])' "$base/model"
"$base/env/bin/python" scripts/reading-embeddings.py "$base/model" "$base/e5.sock"
```

In a second shell, set `BYA_EMBEDDING_SOCKET="$HOME/.cache/silentdiff-e5/e5.sock"` with `export` before launching the server. The server must use the same user and have access to that Unix socket. Keep the usual BYA, AI and Bedrock settings enabled. Leave the socket variable unset to use the existing reader. The web container does not package the Python runtime. A container installation requires a separate worker with a private shared socket directory and matching UID.

For the integration test, set `SILENTDIFF_TEST_DATABASE_URL` to an isolated PostgreSQL database named `silentdiff_test` at 127.0.0.1 with the extension enabled. Run `pnpm exec vitest run tests/reading-vectors.test.ts` with both variables exported. The real ranking test skips when either is missing.

## Checking a draft against the cited clauses

A customer can have 14 days after payment to **request** a refund. The bank may take another five business days to credit it. A draft can use both numbers correctly and still reverse the two deadlines.

The reader checks drafts in both the standard and vector paths. It compares numeric durations with their units, checks the event and action in refund clauses, and looks for evidence of the actor closing an account. It checks named recipients against the information disclosed in each statement. If a check fails, the reader withholds the draft. The additional model review still runs only on the vector path. On the direct summary path, a refund window carries its starting event. Adjacent restrictions such as proof of purchase can prevent an unconditional summary.

The checks recognize common French and English phrasing. They can miss paraphrases and restrictions elsewhere in the document. A successful check alone does not establish that every detail is true.

## Searching for the missing clause

A request deadline cannot tell a customer when the funds will reach their card. The reader checks which stage the visitor asked about and looks for a duration tied to that stage. It also checks customer authority to close an account, named data fields and recipients, and SIM deactivation after inactivity. These checks use fixed French and English patterns. A page containing the topic can still trigger a search. The query uses a constant phrase from the registry. An automatic homepage suggestion can yield its slot to a more relevant help page. The publisher’s own eligible links remain available if discovery yields no usable result.

The reader repeats the check after ranking and on the final citations. An unresolved gap can suppress translation or generation. A stored reading and an explicit catalogue selection never expand to new pages.
