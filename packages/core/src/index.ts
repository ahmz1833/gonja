import type { Location, Profile, StorageService, Target } from './contracts.js'
import { list } from './list.js'
import { edit, folder, move, moveFolder, remove, stat } from './objects.js'
import { applyPolicy, policy, previewPolicy } from './policy.js'
import { registry, storageError, writing, type Context } from './s3.js'
import {
  abortMultipart,
  finishMultipart,
  pending,
  publicUrl,
  signGet,
  signPart,
  signPut,
  startMultipart,
} from './uploads.js'

export * from './contracts.js'
export { validateKey, validatePrefix } from './validation.js'

export function createStorage(profiles: Profile[]): StorageService {
  const resolve = registry(profiles)
  function bind<I extends Location, O>(operation: (ctx: Context, input: I) => Promise<O>) {
    return async (input: I) => {
      try {
        return await operation(resolve(input), input)
      } catch (error) {
        throw storageError(error)
      }
    }
  }
  function write<I extends Target, O>(operation: (ctx: Context, input: I) => Promise<O>) {
    return bind((ctx, input: I) => writing(ctx, [input.key], () => operation(ctx, input)))
  }
  return {
    list: bind(list),
    stat: bind(stat),
    folder: write(folder),
    remove: write(remove),
    edit: write(edit),
    move: bind(move),
    moveFolder: bind(moveFolder),
    signPut: bind(signPut),
    startMultipart: bind(startMultipart),
    signPart: bind(signPart),
    finishMultipart: write(finishMultipart),
    abortMultipart: bind(abortMultipart),
    pending: bind(pending),
    publicUrl: bind(publicUrl),
    signGet: bind(signGet),
    policy: bind(policy),
    previewPolicy: bind(previewPolicy),
    applyPolicy: bind(applyPolicy),
  }
}
