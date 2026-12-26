/**
 * 数据访问层
 *
 * 封装所有对 Supabase todos / profiles 表的读写。
 * 把 DB 的 snake_case 字段转成前端用的 camelCase，
 * 让上层代码（app.js / state.js）完全不需要关心底层结构变化。
 *
 * 字段映射：
 *   DB: id, text, completed, created_by, created_at, completed_by, completed_at
 *   前端: id, text, completed, createdBy,  createdAt,  completedBy,  completedAt
 */

import { supabase, IS_TEST_CHANNEL } from './supabase.js';
import { avatarForUsername } from './avatars.js';
import { toExternal, toNote, toSticker, toTodoComment, toCommentLike } from './transforms.js';
import { storagePathFromUrl } from './storage-utils.js';
// 【成就 F-21 · 2026-12-15 暂停接入】成就起点常量 import 注释保留。
// import { ACHIEVEMENTS_START_AT } from './achievement-rules.js';

// toExternal 已抽到 ./transforms.js（消除与 realtime.js 的双份维护，技术优化清单第6条）
// storagePathFromUrl 已抽到 ./storage-utils.js（消除与 image-utils.js 的双份维护，2026-09-07 基线审查）

/**
 * 清理 Storage 中的对象文件（批量 remove，失败静默）。
 * 独立模块级函数，供 forceDeleteTodo 调用（避免依赖 this 绑定）。
 */
async function cleanupStorageFiles(objectPaths) {
  if (!objectPaths || !objectPaths.length) return;
  const { error } = await supabase.storage.from('todo-attachments').remove(objectPaths);
  if (error) console.warn('[db] 清理 Storage 文件失败（已忽略）:', error.message);
}

/**
 * 包装 Supabase 错误为统一的错误对象
 * 上层用 err.code 判断类型（沿用旧 api.js 的错误码语义）
 */
function wrapError(err, fallbackCode = 'UNKNOWN') {
  const e = new Error(err.message || 'Unknown');
  e.code = err.code || fallbackCode;
  e.status = err.status || 0;
  return e;
}

export const db = {
  /** 拉取所有 todos（仅未删除的，按 pinned DESC、completed ASC、created_at DESC 排序） */
  async listTodos() {
    const { data, error } = await supabase
      .from('todos')
      .select('*')
      .is('deleted_at', null)
      .order('pinned', { ascending: false })
      .order('completed', { ascending: true })
      .order('created_at', { ascending: false });
    if (error) throw wrapError(error);
    return (data || []).map(toExternal);
  },

  /** 创建 todo（created_by 必须是当前用户 id）
   *  imagePath 可选：若创建时已上传好图片，直接写入（避免再发一次 update）
   *  rarity 可选：隐藏款稀有度（rare/epic/legendary），不传则写 common；由前端开奖后传入
   *  容错：若 SQL 迁移未执行（rarity 列不存在，42703），降级为不带 rarity 插入，
   *       保证核心添加功能不受影响（与 listProfiles 对 last_seen_at 的降级同模式）。 */
  async createTodo(text, userId, imagePath, rarity) {
    // 隐藏款新建时写 rarity_seen=false：对方端首次收到推送时播「惊喜揭晓」，播完回标 true。
    // 旧实现恒写 true，而 realtime 的揭晓守卫要求 === false —— 于是这条链路从未触发过
    // （生产库实证 2026-09-16：12 条隐藏款待办，rarity_seen 全为 true，一条揭晓都没播过）。
    const hidden = !!rarity && rarity !== 'common';
    const row = { text, created_by: userId, completed: false, rarity: rarity || 'common', rarity_seen: !hidden };
    if (imagePath) row.image_path = imagePath;
    let { data, error } = await supabase
      .from('todos')
      .insert(row)
      .select()
      .single();
    // PGRST204 = PostgREST schema cache 找不到 rarity/rarity_seen 列（迁移未执行），降级重试
    // （PostgREST 在请求层拦截，不到 DB 层，所以不是 PG 的 42703）
    if (error && error.code === 'PGRST204') {
      const fallbackRow = { text, created_by: userId, completed: false };
      if (imagePath) fallbackRow.image_path = imagePath;
      const retry = await supabase.from('todos').insert(fallbackRow).select().single();
      error = retry.error;
      data = retry.data;
    }
    if (error) throw wrapError(error, 'INVALID_INPUT');
    return toExternal(data);
  },

  /** 设置完成状态（同时维护 completed_by / completed_at 一致性） */
  async setCompleted(id, completed, userId) {
    const patch = completed
      ? {
          completed: true,
          completed_by: userId,
          completed_at: new Date().toISOString(),
        }
      : {
          completed: false,
          completed_by: null,
          completed_at: null,
        };
    const { data, error } = await supabase
      .from('todos')
      .update(patch)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toExternal(data);
  },

  /**
   * 更新待办文案（只改 text，不动 completed/created_by 等其他字段）。
   * text 受 schema 的 CHECK (char_length <= 200) 约束，超长会被 DB 拒绝。
   */
  async updateTodoText(id, text) {
    const { data, error } = await supabase
      .from('todos')
      .update({ text })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toExternal(data);
  },

  /** 删除 todo（软删除：标记 deleted_at，不物理删除，可恢复） */
  async deleteTodo(id) {
    const { error } = await supabase
      .from('todos')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw wrapError(error);
  },

  // ===== 回收站（软删除的 UI 层）=====

  /** 拉取所有已软删除的 todos（回收站，按删除时间倒序） */
  async listDeletedTodos() {
    const { data, error } = await supabase
      .from('todos')
      .select('*')
      .not('deleted_at', 'is', null)
      .order('deleted_at', { ascending: false });
    if (error) throw wrapError(error);
    return (data || []).map(toExternal);
  },

  /** 恢复一条已软删除的 todo（deleted_at 置 null） */
  async restoreTodo(id) {
    const { data, error } = await supabase
      .from('todos')
      .update({ deleted_at: null })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toExternal(data);
  },

  /**
   * 永久删除一条 todo（经 purge_todo RPC 单行物理删除，并清理其图片 Storage 文件）。
   * 仅回收站里的「永久删除」按钮调用；普通删除仍走软删除。
   * 铁律九（W5 阶段①）：RPC 只允许删已软删（deleted_at 非空）的单条；活跃待办会被拒。
   */
  async forceDeleteTodo(id) {
    // 物理删除前先取出图片路径，删除成功后据此清理 Storage 孤儿文件
    let objectPaths = [];
    try {
      const { data: row } = await supabase
        .from('todos')
        .select('image_path, image_paths')
        .eq('id', id)
        .maybeSingle();
      if (row) {
        const urls = Array.isArray(row.image_paths) && row.image_paths.length
          ? row.image_paths
          : row.image_path ? [row.image_path] : [];
        objectPaths = urls.map((u) => storagePathFromUrl(u, 'todo-attachments')).filter(Boolean);
      }
    } catch (e) {
      console.warn('[db] 读取待删除图片路径失败（继续物理删除）:', e.message);
    }
    const { error } = await supabase.rpc('purge_todo', { p_id: id });
    if (error) throw wrapError(error);
    // 物理删后清理 Storage 文件（失败静默：孤儿文件无害，免费层空间足够）
    if (objectPaths.length) {
      cleanupStorageFiles(objectPaths).catch(() => {});
    }
  },

  /** 清理 Storage 中的对象文件（批量 remove，失败静默）——保留为 db 方法，供需要时显式调用 */
  async cleanupStorage(objectPaths) {
    await cleanupStorageFiles(objectPaths);
  },

  /**
   * 设置/取消"轻轻提醒"标记（克制提醒功能）。
   * @param {string} id todo id
   * @param {string|null} userId 标记者 id（取消传 null）
   */
  async setNudge(id, userId) {
    const { data, error } = await supabase
      .from('todos')
      .update({ nudge_by: userId })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toExternal(data);
  },

  /**
   * 设置/更换一条待办的到点提醒（本地通知；App 端由 reminder.js 调度）。
   * 三件套一起写：remind_at / remind_scope / remind_by，
   * DB CHECK（remind_consistent）要求同非空，半空写入会被 23514 拒绝。
   * @param {string} id todo id
   * @param {string} remindAtISO 提醒时间（UTC ISO 串）
   * @param {'both'|'self'|'partner'} scope 提醒范围（相对设置者：both=双方 / self=仅自己 / partner=仅对方）
   * @param {string} by 设置者 userId（scope 语义的参照点）
   * @returns {Promise<Object>} 更新后的 todo 对象
   */
  async setReminder(id, remindAtISO, scope, by) {
    const { data, error } = await supabase
      .from('todos')
      .update({ remind_at: remindAtISO, remind_scope: scope, remind_by: by })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toExternal(data);
  },

  /**
   * 清除一条待办的提醒（三列一起置 NULL，满足 remind_consistent CHECK）。
   * @returns {Promise<Object>} 更新后的 todo 对象
   */
  async clearReminder(id) {
    const { data, error } = await supabase
      .from('todos')
      .update({ remind_at: null, remind_scope: null, remind_by: null })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toExternal(data);
  },

  /**
   * 切换待办置顶状态。
   * @param {string} id todo id
   * @param {boolean} pinned 是否置顶
   * @returns {Promise<Object>} 更新后的 todo 对象
   */
  async togglePin(id, pinned) {
    const { data, error } = await supabase
      .from('todos')
      .update({ pinned })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toExternal(data);
  },

  /**
   * 设置/更换/删除 todo 的图片。
   * @param {string} id todo id
   * @param {string|null} imagePath 图片 public URL（null=删除图片）
   * @param {string|null} prevPath 旧 URL（更换/删除时用于清理旧文件，可选）
   */
  async setImage(id, imagePath) {
    const { data, error } = await supabase
      .from('todos')
      .update({ image_path: imagePath })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    // 删除/换图都不再物理删 Storage 文件（软删除精神：误删可由后台恢复，
    // 孤儿文件无害，免费层空间足够）。如需清理走后台脚本。
    return toExternal(data);
  },

  /**
   * 设置 todo 的多图数组（覆盖语义：传新数组替换整体）。
   * @param {string} id todo id
   * @param {string[]|null} imagePaths 图片 URL 数组（null/空=删除所有图）
   */
  async setImagePaths(id, imagePaths) {
    // 多图写 image_paths；同时同步旧列 image_path = 首张（或 null）。
    // 否则删最后一张时 image_paths=null，toExternal fallback 到旧列 image_path，
    // 图片"复活"——旧数据待办删图失败的根因。
    const paths = imagePaths && imagePaths.length ? imagePaths : null;
    const { data, error } = await supabase
      .from('todos')
      .update({
        image_paths: paths,
        image_path: paths ? paths[0] : null,
      })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toExternal(data);
  },

  /**
   * 拉取所有 profiles（用于构建 userId → displayName / avatar / lastSeenAt 映射）。
   * 容错：若 last_seen_at 列不存在（SQL 迁移未执行），降级为不带该字段重查，
   *      避免加字段导致整个 profiles 加载失败 → 待办不显示创建者。
   * 【2026-12-14】不再读 equipped_title：称号功能已删除（列保留不用）。
   */
  async listProfiles() {
    let { data, error } = await supabase
      .from('profiles')
      .select('id, username, display_name, last_seen_at');
    if (error) {
      // 列不存在的错误（Postgrest 错误码 42703 / PGRST204），降级为不带 last_seen_at
      // 保守起见：任何错误都尝试一次降级查询，失败才真正抛出
      const fallback = await supabase
        .from('profiles')
        .select('id, username, display_name');
      if (fallback.error) throw wrapError(fallback.error);
      data = fallback.data;
    }
    return (data || []).map((p) => ({
      id: p.id,
      username: p.username,
      displayName: p.display_name,
      avatar: avatarForUsername(p.username),
      lastSeenAt: p.last_seen_at || null,
    }));
  },

  /**
   * 更新自己的最后在线时间（打开 APP + 定时心跳时调用）。
   * 失败静默（last_seen 是锦上添花，不能影响主流程；列不存在时调用方已 catch）。
   */
  async updateLastSeen(userId) {
    const { error } = await supabase
      .from('profiles')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', userId);
    if (error) throw wrapError(error);
  },

  /**
   * 打开计数：给自己的 login_count_for_partner +1。
   * 含义："我又打开了一次 App，对方还没看到"。对方打开 App 时会据此播 N 下光晕，然后清零。
   * 每次"冷启动"App 都 +1（不管是不是登录态）。
   * 失败静默（光晕是锦上添花）。
   */
  async incrementLoginCount(userId) {
    // 用 RPC 原子自增（避免读-改-写竞态）
    const { error } = await supabase.rpc('increment_login_count', { target_uid: userId });
    if (error) {
      // RPC 不存在（迁移未执行）时静默降级，不抛错
      console.warn('[db] incrementLoginCount 失败（已忽略）:', error.message);
    }
  },

  /**
   * 消费对方的打开计数：读取并清零（原子操作，通过 SECURITY DEFINER 函数绕过 RLS）。
   * @param {string} partnerId 对方的 userId
   * @returns {Promise<number>} 对方累积的、尚未被看到的打开次数（看完即清零）
   */
  async consumePartnerLoginCount(partnerId) {
    const { data, error } = await supabase.rpc('consume_login_count', { target_uid: partnerId });
    if (error) {
      console.warn('[db] consumePartnerLoginCount 失败（已忽略）:', error.message);
      return 0;
    }
    return data || 0;
  },

  // ===== 悄悄留言（daily_notes，阅后即焚）=====
  // 语义：每条留言独立保留，互不覆盖。接收方读某条 → 标记已读 → 删除该条（逐条即焚）。

  /** 拉取所有留言（仅未删除的，含 read_by 状态，按时间正序） */
  async listNotes() {
    const { data, error } = await supabase
      .from('daily_notes')
      .select('id, day_key, author_id, content, read_by, deleted_at, created_at')
      .is('deleted_at', null)
      .order('created_at', { ascending: true });
    if (error) throw wrapError(error);
    return (data || []).map(toNote);
  },

  /** 发一条悄悄留言（逐条独立，不清旧留言） */
  async sendNote(content, userId) {
    const { data, error } = await supabase
      .from('daily_notes')
      .insert({ author_id: userId, content })
      .select('id, day_key, author_id, content, read_by, created_at')
      .single();
    if (error) throw wrapError(error, 'INVALID_INPUT');
    return toNote(data);
  },

  /** 标记某条留言为「我已读」（阅后即焚第一步，区分谁读过） */
  async markNoteRead(id, userId) {
    const { data, error } = await supabase
      .from('daily_notes')
      .update({ read_by: userId })
      .eq('id', id)
      .select('id, day_key, author_id, content, read_by, created_at')
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toNote(data);
  },

  /** 阅后即焚：软删除指定一条留言（标记 deleted_at，不碰别人的） */
  async deleteNote(id) {
    const { error } = await supabase
      .from('daily_notes')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw wrapError(error);
  },

  // ===== 任务表情反应（reactions）=====

  /** 拉取全部表情反应（todoId → emoji 数组） */
  async listReactions() {
    const { data, error } = await supabase
      .from('reactions')
      .select('id, todo_id, user_id, emoji, created_at');
    if (error) throw wrapError(error);
    return (data || []).map((r) => ({
      id: r.id,
      todoId: r.todo_id,
      userId: r.user_id,
      emoji: r.emoji,
      createdAt: r.created_at,
    }));
  },

  /** 贴一条表情（UNIQUE 约束保证幂等，重复会被 DB 忽略） */
  async addReaction(todoId, emoji, userId) {
    const { data, error } = await supabase
      .from('reactions')
      .insert({ todo_id: todoId, user_id: userId, emoji })
      .select('id, todo_id, user_id, emoji, created_at')
      .single();
    // 23505 = unique_violation：已存在，视为已贴成功（幂等）
    if (error) {
      if (error.code === '23505') return null;
      throw wrapError(error);
    }
    return {
      id: data.id,
      todoId: data.todo_id,
      userId: data.user_id,
      emoji: data.emoji,
      createdAt: data.created_at,
    };
  },

  /** 取消一条表情（emoji 可传单个值或数组，数组用于兼容旧 emoji 数据） */
  async removeReaction(todoId, emoji, userId) {
    const emojis = Array.isArray(emoji) ? emoji : [emoji];
    const { error } = await supabase
      .from('reactions')
      .delete()
      .eq('todo_id', todoId)
      .eq('user_id', userId)
      .in('emoji', emojis);
    if (error) throw wrapError(error);
  },

  // ===== 待办留言板（todo_comments + comment_likes）=====
  // 语义：同一待办下两人各自的留言逐条保留（不覆盖），可回复某条。删除=软删除（铁律九）。

  /**
   * 拉取全部留言，**含软删除行**：
   *   · 软删行要用来解析「回复 @昵称」的前缀（父留言被删后回复仍要显示是谁说的）
   *   · 渲染与计数由 comment-logic 过滤，调用方不必再筛
   * 表数据量级 = 两人份的短句，整表拉取（与 listTodos / listNotes 同策略）。
   */
  async listComments() {
    const { data, error } = await supabase
      .from('todo_comments')
      .select('id, todo_id, author_id, parent_id, content, edited_at, deleted_at, created_at')
      .order('created_at', { ascending: true });
    if (error) throw wrapError(error);
    return (data || []).map(toTodoComment);
  },

  /** 发一条留言（parentId 非空 = 回复某条） */
  async createComment(todoId, content, userId, parentId) {
    const { data, error } = await supabase
      .from('todo_comments')
      .insert({ todo_id: todoId, author_id: userId, content, parent_id: parentId || null })
      .select('id, todo_id, author_id, parent_id, content, edited_at, deleted_at, created_at')
      .single();
    if (error) throw wrapError(error, 'INVALID_INPUT');
    return toTodoComment(data);
  },

  /** 改自己的留言（RLS 层面只允许动 author_id = 自己的行） */
  async updateComment(id, content) {
    const { data, error } = await supabase
      .from('todo_comments')
      .update({ content, edited_at: new Date().toISOString() })
      .eq('id', id)
      .select('id, todo_id, author_id, parent_id, content, edited_at, deleted_at, created_at')
      .maybeSingle();
    if (error) throw wrapError(error);
    if (!data) throw wrapError({ message: 'NOT_FOUND', code: 'NOT_FOUND' });
    return toTodoComment(data);
  },

  /** 软删除自己的一条留言（不物理移除，回收站不展示留言） */
  async deleteComment(id) {
    const { error } = await supabase
      .from('todo_comments')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw wrapError(error);
  },

  /** 拉取全部留言爱心（commentId 分桶由调用方做） */
  async listCommentLikes() {
    const { data, error } = await supabase
      .from('comment_likes')
      .select('id, comment_id, user_id, created_at');
    if (error) throw wrapError(error);
    return (data || []).map(toCommentLike);
  },

  /** 贴爱心（UNIQUE(comment_id, user_id) 保证幂等，重复插入被忽略） */
  async addCommentLike(commentId, userId) {
    const { data, error } = await supabase
      .from('comment_likes')
      .insert({ comment_id: commentId, user_id: userId })
      .select('id, comment_id, user_id, created_at')
      .single();
    if (error) {
      if (error.code === '23505') return null; // 已贴过，视为成功
      throw wrapError(error);
    }
    return toCommentLike(data);
  },

  /** 取消爱心 */
  async removeCommentLike(commentId, userId) {
    const { error } = await supabase
      .from('comment_likes')
      .delete()
      .eq('comment_id', commentId)
      .eq('user_id', userId);
    if (error) throw wrapError(error);
  },

  // ===== 收集图鉴（stickers，两人共享一本）=====

  /** 拉取全部已解锁贴纸（共享图鉴，所有 authenticated 可见） */
  async listStickers() {
    const { data, error } = await supabase
      .from('stickers')
      .select('id, sticker_key, rarity, star_level, unlocked_by, todo_id, unlocked_at');
    if (error) throw wrapError(error);
    return (data || []).map(toSticker);
  },

  /**
   * 解锁一张贴纸（添加待办开出隐藏款时调用，无需完成）。
   * 用 upsert + onConflict('sticker_key') 保证幂等：同一张贴纸重复解锁被忽略。
   * @returns {Promise<Object|null>} 新解锁的贴纸对象；若已存在（重复解锁）返回 null
   */
  async unlockSticker(stickerKey, rarity, userId, todoId) {
    const { data, error } = await supabase
      .from('stickers')
      .upsert(
        { sticker_key: stickerKey, rarity, unlocked_by: userId, todo_id: todoId || null },
        { onConflict: 'sticker_key', ignoreDuplicates: true }
      )
      .select('id, sticker_key, rarity, star_level, unlocked_by, todo_id, unlocked_at');
    if (error) throw wrapError(error);
    // ignoreDuplicates:true 时，已存在的行不会返回 → data 为空数组 = 重复解锁
    if (!data || data.length === 0) return null;
    return toSticker(data[0]);
  },

  /**
   * 升星一颗贴纸（批次 4，docs/sticker-book-roadmap.md §7）。
   * **乐观守卫**：UPDATE 带 `WHERE star_level = <期望值>`——对方同刻升过这颗
   * （或本地星级滞后）时 0 行更新，返回 null，调用方顺延下一张候选
   * （与解锁路径"撞 UNIQUE 自愈"同一思路：以数据库结果为准，不信本地计数）。
   * @param {string} id 贴纸行 id
   * @param {number} expectedStar 本地看到的当前星级（0/1）
   * @returns {Promise<Object|null>} 升星成功的贴纸；守卫未过（0 行更新）返回 null
   */
  async upgradeStickerStar(id, expectedStar) {
    const { data, error } = await supabase
      .from('stickers')
      .update({ star_level: expectedStar + 1 })
      .eq('id', id)
      .eq('star_level', expectedStar)
      .select('id, sticker_key, rarity, star_level, unlocked_by, todo_id, unlocked_at');
    if (error) throw wrapError(error);
    if (!data || data.length === 0) return null;
    return toSticker(data[0]);
  },

  /**
   * 隐藏款开出总次数（供集齐纪念卡统计，见 memorial-card.js）。
   * 计 todos 表 rarity 为隐藏三档的行数——**不过滤 deleted_at**：软删行也计入，
   * 语义是"开出过"（2026-10-04 路线图批次 1 定稿，无需改表）。
   * @returns {Promise<number>}
   */
  async countHiddenReveals() {
    const { count, error } = await supabase
      .from('todos')
      .select('id', { count: 'exact', head: true })
      .in('rarity', ['rare', 'epic', 'legendary']);
    if (error) throw wrapError(error);
    return count || 0;
  },

  /**
   * 标记一条隐藏款待办为"已被看过"（对方端首次见到播完惊喜提示后回标）。
   * 失败静默（锦上添花字段，不影响主流程）。
   */
  async markRaritySeen(id) {
    const { error } = await supabase
      .from('todos')
      .update({ rarity_seen: true })
      .eq('id', id);
    if (error) console.warn('[db] markRaritySeen 失败（已忽略）:', error.message);
  },

  // ===== 你们的花（共享养花 + 花谱，2026-12-15 真实玩法）=====
  // 写操作全部走服务端原子 RPC（supabase/migration-bloom-gameplay.sql）：
  // 入账幂等 + 每日上限 + 扣减/入谱/抽奖全在数据库事务里保证，不靠前端自觉。
  // 每个方法返回最新状态快照（jsonb：wallet / state / book / lockedCount）。
  // 失败抛 wrapError，由 bloom.js 的调用方静默降级（绝不打断待办主流程）。

  /** 读取养花完整状态快照 */
  async bloomGetState() {
    const { data, error } = await supabase.rpc('bloom_get_state');
    if (error) throw wrapError(error);
    return data;
  },

  /** 每日登录入账（+1 水滴，每账号每天一次幂等）→ 快照 + granted */
  async bloomDailyLogin() {
    const { data, error } = await supabase.rpc('bloom_daily_login');
    if (error) throw wrapError(error);
    return data;
  },

  /** 待办入账：kind='create'（+1 花肥）| 'complete'（+2 花肥）→ 快照 + ok/reason/reward */
  async bloomTodoReward(todoId, kind) {
    const { data, error } = await supabase.rpc('bloom_todo_reward', { p_todo_id: todoId, p_kind: kind });
    if (error) throw wrapError(error);
    return data;
  },

  /** 手动浇灌：kind='water'（-1 水滴 / +1 养分）| 'fertilizer'（-1 花肥 / +3 养分） */
  async bloomFeed(kind) {
    const { data, error } = await supabase.rpc('bloom_feed', { p_kind: kind });
    if (error) throw wrapError(error);
    return data;
  },

  /** 入谱：养分满 30 的植株收进花谱（首次写日期、次数 +1、进入种子袋或终局 done） */
  async bloomArchive() {
    const { data, error } = await supabase.rpc('bloom_archive');
    if (error) throw wrapError(error);
    return data;
  },

  /** 开种子袋：从尚未解锁品种随机抽 1 种并直接落土 */
  async bloomOpenSeedbag() {
    const { data, error } = await supabase.rpc('bloom_open_seedbag');
    if (error) throw wrapError(error);
    return data;
  },

  /**
   * 送 ta 一朵花（花礼，2026-12-24 花房改版）：
   * 服务端校验已盛开 / 每人每天 1 朵（Asia/Shanghai 自然日）/ 对方未拆不可叠送。
   * 返回快照 + ok/reason/giftId/species。
   */
  async bloomSendGift(species, recipientId) {
    const { data, error } = await supabase.rpc('bloom_send_gift', {
      p_species: species, p_recipient_id: recipientId,
    });
    if (error) throw wrapError(error);
    return data;
  },

  /**
   * 收下对方送的一朵花（花礼）：只置 accepted_at，不消耗花谱、不设过期。
   * 返回快照 + ok/reason/giftId；已收/不存在返回 ok=false 不重复写。
   */
  async bloomAcceptGift(giftId) {
    const { data, error } = await supabase.rpc('bloom_accept_gift', { p_gift_id: giftId });
    if (error) throw wrapError(error);
    return data;
  },

  /**
   * 放走今天的访客（来访者玩法，2026-12-26，supabase/migration-bloom-visitors.sql）：
   * 先点先得原子占用（写 released_at/by 与余温）；已放走/无访客返回 ok=false + 最新快照。
   * 返回快照 + ok/reason/visitorKind/releasedBy。
   */
  async bloomReleaseVisitor() {
    const { data, error } = await supabase.rpc('bloom_release_visitor');
    if (error) throw wrapError(error);
    return data;
  },

  /**
   * 测试环境专用：重置养花进度并补满测试资源（初始玫瑰 0 养分、花谱仅玫瑰、水滴/花肥各 60）。
   * 仅测试库存在该 RPC（supabase/test-only/bloom-test-reset.sql）；测试重置仅测试渠道包可用：
   * 生产渠道包即便切到测试环境，也在发请求前被 IS_TEST_CHANNEL 兜底拒绝。
   */
  async bloomTestReset() {
    // 生产渠道包兜底：即便从控制台直接调用也不出网（生产库也没有该函数）
    if (!IS_TEST_CHANNEL) throw new Error('测试重置仅在测试通道可用');
    const { data, error } = await supabase.rpc('bloom_test_reset');
    if (error) throw wrapError(error);
    return data;
  },

  /**
   * 测试环境专用：钉死今日访客种类（supabase/test-only/bloom-visitor-test.sql）。
   * 测试渠道 + 测试环境的花房「场景测试」面板调用；kind = null（今日无访客）| 'butterfly' | 'firefly' | 'sparrow'。
   * opts.releasedBy / opts.releasedAt（可选）：模拟「另一伴放走了它」——传另一伴 uid 与当前时间，
   * 服务端只对非放走者返回 warmth（余温），测试面板「余温」行即走此路径在单账号上验收带名字的话。
   * 生产渠道包兜底：即便控制台直调也在发请求前拒绝（生产库也没有该 RPC）；返回 bloom_get_state 同构快照 + ok。
   * 【测试渠道专用·花房测试工具】发布生产前可随 bloom-test-tools.js 一并注释（勿删除）。
   */
  async bloomVisitorTestSet(kind = null, opts = {}) {
    if (!IS_TEST_CHANNEL) throw new Error('测试访客切换仅在测试通道可用');
    const o = opts && typeof opts === 'object' ? opts : {};
    const releasedBy = o.releasedBy ? String(o.releasedBy) : null;
    const releasedAt = o.releasedAt ? String(o.releasedAt) : null;
    const { data, error } = await supabase.rpc('bloom_visitor_test_set', {
      p_kind: kind == null ? null : String(kind),
      p_released_by: releasedBy,
      p_released_at: releasedAt,
      p_month_count: 0,
    });
    if (error) throw wrapError(error);
    return data;
  },

  // 【成就 F-21 · 2026-12-15 暂停接入】以下成就读写方法整体注释保留（测试环境不加载）。
  // 恢复时解开本段与文件顶部的 ACHIEVEMENTS_START_AT import，并同步解开 app.js / sticker-book.js /
  // index.html 里的同名标记。
  //   // ===== 成就（F-21，判定见 achievement-rules.js）=====
  //   // 语义：全表只有一份账本（两人共用），任一方触发即解锁；
  //   // 计数类写入失败一律静默（成就不能阻断待办主流程），解锁类可冷启动补齐。
  //
  //   /**
  //    * 拉取成就账本（含"只计了数、还没解锁"的行）。
  //    * @returns {Promise<Array<{key:string, stage:number, triggeredBy:string|null,
  //    *   unlockedAt:string|null, upgradedAt:string|null, mergedAt:string|null,
  //    *   lastCountedAt:string|null, progress:Object}>>>}
  //    */
  //   async listAchievements() {
  //     const { data, error } = await supabase
  //       .from('achievements')
  //       .select('key, stage, triggered_by, unlocked_at, upgraded_at, merged_at, last_counted_at, progress');
  //     if (error) {
  //       console.warn('[db] listAchievements 失败（成就视图降级为空）:', error.message);
  //       return [];
  //     }
  //     return (data || []).map((a) => ({
  //       key: a.key,
  //       stage: a.stage || 0,
  //       triggeredBy: a.triggered_by || null,
  //       unlockedAt: a.unlocked_at || null,
  //       upgradedAt: a.upgraded_at || null,
  //       mergedAt: a.merged_at || null,
  //       lastCountedAt: a.last_counted_at || null,
  //       progress: a.progress || {},
  //     }));
  //   },
  //
  //   /**
  //    * 计数高水位 → `{ [achievementKey]: number }`（按 key 取两人中的最大值）。
  //    * 直接作为 `evaluateAchievements({ progress })` 的入参：
  //    *   · 一件一件的高水位存的就是"两人合计已完成数"，所以取 max 而不是 sum（sum 会双计）
  //    *   · 心有灵犀 / 替 ta 记着 / 十封信是全局次数，同理取 max
  //    */
  //   async listAchievementProgress() {
  //     const { data, error } = await supabase
  //       .from('achievement_progress')
  //       .select('achievement_key, user_id, value');
  //     if (error) {
  //       console.warn('[db] listAchievementProgress 失败（按 0 处理）:', error.message);
  //       return {};
  //     }
  //     const map = {};
  //     for (const row of data || []) {
  //       const key = row.achievement_key;
  //       const value = Number(row.value) || 0;
  //       map[key] = Math.max(map[key] || 0, value);
  //     }
  //     return map;
  //   },
  //
  //   /**
  //    * 打开计数：自己的 total_open_count +1，返回**两人合计**（常来看看用合计口径）。
  //    * 与 incrementLoginCount 的区别：那个是"对方还没看到"的未读式计数（会被清零），
  //    * 这个只增不减，且**绝不复用 login_count_for_partner**（US-05 AC4）。
  //    * 失败静默返回 null（冷启动不能被成就拖住）。
  //    * @returns {Promise<number|null>} 两人合计打开次数
  //    */
  //   async incrementTotalOpenCount() {
  //     const { data, error } = await supabase.rpc('increment_total_open_count');
  //     if (error) {
  //       console.warn('[db] incrementTotalOpenCount 失败（已忽略）:', error.message);
  //       return null;
  //     }
  //     return typeof data === 'number' ? data : Number(data) || 0;
  //   },
  //
  //   /**
  //    * 幂等解锁 / 升阶（服务端取最大档位；双端同时触发只留一条记录）。
  //    * @param {string} key 成就键
  //    * @param {number} stage 目标档位（1..4）
  //    * @param {string|null} moment 达成时刻（ISO；默认服务端 now）
  //    * @param {Object} progress 附加数据（如合体/计数）
  //    * @returns {Promise<Object|null>} 服务端结果行；失败 null
  //    */
  //   async unlockAchievement(key, stage, moment, progress) {
  //     const { data, error } = await supabase.rpc('unlock_achievement', {
  //       p_key: key,
  //       p_stage: stage,
  //       p_moment: moment || new Date().toISOString(),
  //       p_progress: progress || {},
  //     });
  //     if (error) {
  //       console.warn('[db] unlockAchievement 失败（下次对账补齐）:', error.message);
  //       return null;
  //     }
  //     const row = Array.isArray(data) ? data[0] : data;
  //     return row || null;
  //   },
  //
  //   /** 合体达成（主成就的升级态；只记录第一次）。失败静默返回 null。 */
  //   async mergeAchievement(key, moment) {
  //     const { data, error } = await supabase.rpc('merge_achievement', {
  //       p_key: key,
  //       p_moment: moment || new Date().toISOString(),
  //     });
  //     if (error) {
  //       console.warn('[db] mergeAchievement 失败（下次对账补齐）:', error.message);
  //       return null;
  //     }
  //     const row = Array.isArray(data) ? data[0] : data;
  //     return row || null;
  //   },
  //
  //   /**
  //    * 高水位计数（只增不减）：撤销完成 / 取消提醒 / 阅后即焚都不允许回退。
  //    * @returns {Promise<number|null>} 写入后的值；失败 null
  //    */
  //   async setAchievementProgress(key, value, userId) {
  //     const { data, error } = await supabase.rpc('set_achievement_progress', {
  //       p_key: key,
  //       p_value: Math.max(0, Math.floor(Number(value) || 0)),
  //       p_user_id: userId || null,
  //     });
  //     if (error) {
  //       console.warn('[db] setAchievementProgress 失败（已忽略）:', error.message);
  //       return null;
  //     }
  //     return typeof data === 'number' ? data : Number(data) || 0;
  //   },
  //
  //   /**
  //    * 计数类原子计数（心有灵犀）：服务端比较 last_counted_at，不足最小间隔不重复计。
  //    * 双端同时判定只有一端能 +1（US-09 AC11）。
  //    * @returns {Promise<{count:number, counted:boolean}|null>}
  //    */
  //   async recordAchievementCount(key, minIntervalSeconds, triggeredBy) {
  //     const { data, error } = await supabase.rpc('record_achievement_count', {
  //       p_key: key,
  //       p_min_interval_seconds: minIntervalSeconds || 0,
  //       p_triggered_by: triggeredBy || null,
  //       p_moment: new Date().toISOString(),
  //     });
  //     if (error) {
  //       console.warn('[db] recordAchievementCount 失败（已忽略）:', error.message);
  //       return null;
  //     }
  //     const row = Array.isArray(data) ? data[0] : data;
  //     if (!row) return null;
  //     return { count: Number(row.new_count) || 0, counted: Boolean(row.counted) };
  //   },
  //
  //   /**
  //    * 拉取心里话**全部行（含已焚毁）**：十封信要数历史。
  //    * listNotes 过滤 deleted_at 是给聊天视图用的 —— 用它数成就，一定会显示 4/10。
  //    */
  //   async listNotesForAchievements() {
  //     const { data, error } = await supabase
  //       .from('daily_notes')
  //       .select('id, author_id, read_by, created_at, deleted_at')
  //       .order('created_at', { ascending: true });
  //     if (error) {
  //       console.warn('[db] listNotesForAchievements 失败（按空处理）:', error.message);
  //       return [];
  //     }
  //     return (data || []).map((n) => ({
  //       id: n.id,
  //       authorId: n.author_id,
  //       readBy: n.read_by || null,
  //       createdAt: n.created_at,
  //       deletedAt: n.deleted_at || null,
  //     }));
  //   },
  //
  //   /**
  //    * 我为对方设过多少次提醒（替 ta 记着）。
  //    * events 表只给 service_role 读（两人互不可见），所以走 SECURITY DEFINER 的聚合 RPC：
  //    * 只回一个数字，不泄露任何对方的原始行为。按 todo_id 去重，同一待办重复设只计一次。
  //    * `p_since` 卡起算时刻：其余 9 条成就只统计 achievements_start_at 之后（G-04.2）。
  //    * @returns {Promise<number>} 失败按 0（成就静默降级）
  //    */
  //   async countPartnerReminderSet() {
  //     const { data, error } = await supabase.rpc('count_achievement_events', {
  //       p_name: 'reminder_set',
  //       p_scopes: ['both', 'partner'],
  //       p_since: ACHIEVEMENTS_START_AT,
  //     });
  //     if (error) {
  //       console.warn('[db] countPartnerReminderSet 失败（按 0 处理）:', error.message);
  //       return 0;
  //     }
  //     return Number(data) || 0;
  //   },

};

// toSticker / toNote 已抽到 ./transforms.js
