// loginbase stores email codes in KV and rewrites the attempt counter with the code's remaining
// lifetime. Workers KV rejects any expirationTtl below 60, which used to throw in the last minute
// and leave the code usable. This wrapper covers only the code: and delete_code: keys:
// - put clamps the TTL to at least 60 s; a failed counter write deletes the code before rethrowing.
// - get drops a record whose issuedAt is CODE_TTL_SECONDS or older and deletes it.
// Every other key and method passes straight through to the bound AUTH_KV.
import { CODE_TTL_SECONDS } from "loginbase";

const CODE_KEY = /^(?:code|delete_code):/;
const KV_MIN_EXPIRATION_TTL_SECONDS = 60;

interface CodeRecord {
  attempts?: number;
  issuedAt?: number;
}

function isCodeKey(key: string | string[]): key is string {
  return typeof key === "string" && CODE_KEY.test(key);
}

function readRecord(value: string | ArrayBuffer | ArrayBufferView | ReadableStream): CodeRecord | null {
  if (typeof value !== "string") return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed !== null && typeof parsed === "object" ? (parsed as CodeRecord) : null;
  } catch {
    return null;
  }
}

export function createCodeKv(kv: KVNamespace): KVNamespace {
  return new Proxy(kv, {
    get(target, property) {
      if (property === "get") {
        return async (
          key: string | string[],
          options?: KVNamespaceGetOptions<"text"> | Partial<KVNamespaceGetOptions<undefined>>,
        ) => {
          const value = await target.get(key as never, options as never);
          if (!isCodeKey(key) || typeof value !== "string") return value;
          const record = readRecord(value);
          if (
            record &&
            typeof record.issuedAt === "number" &&
            Date.now() - record.issuedAt >= CODE_TTL_SECONDS * 1000
          ) {
            await target.delete(key);
            return null;
          }
          return value;
        };
      }
      if (property === "put") {
        return async (
          key: string,
          value: string | ArrayBuffer | ArrayBufferView | ReadableStream,
          options?: KVNamespacePutOptions,
        ) => {
          if (!isCodeKey(key)) return target.put(key, value, options);
          const record = readRecord(value);
          const expirationTtl = Math.max(
            KV_MIN_EXPIRATION_TTL_SECONDS,
            options?.expirationTtl ?? CODE_TTL_SECONDS,
          );
          try {
            await target.put(key, value, { ...options, expirationTtl });
          } catch (error) {
            if (record && Number(record.attempts) > 0) await target.delete(key);
            throw error;
          }
        };
      }
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
