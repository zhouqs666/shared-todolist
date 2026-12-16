-- ============================================================
-- 你们的花：花种目录扩充 25 种（总数 30：现有 5 + 新增 25）
--
-- 只做数据插入：不改 bloom_species 表结构、不改任何 RPC 函数。
-- 抽奖池 = bloom_species 中尚未出现在 bloom_book 里的品种（RPC 动态计算），
-- 因此插入这 25 行后：种子袋可抽品种 = 30 - 已解锁数，lockedCount 同步变化。
--
-- 幂等：ON CONFLICT (species_key) DO NOTHING；sort_order 接现有 5 种排 6..30。
-- 现有 5 行（rose/tulip/lily/sunflower/bellflower 的 sort_order 1..5）不改。
--
-- 执行（测试库与生产库均适用；生产写入需 --confirm 逐字文件名）：
--   node scripts/apply-sql.mjs supabase/migration-bloom-species-expand.sql --project test --apply
--   node scripts/apply-sql.mjs supabase/migration-bloom-species-expand.sql --project prod --apply --confirm migration-bloom-species-expand.sql
-- ============================================================

INSERT INTO bloom_species (species_key, display_name, sort_order) VALUES
  ('cherry_blossom',   '樱花',   6),
  ('peony',            '牡丹',   7),
  ('hydrangea',        '绣球',   8),
  ('carnation',        '康乃馨', 9),
  ('daisy',            '雏菊',   10),
  ('lavender',         '薰衣草', 11),
  ('lily_of_the_valley', '铃兰', 12),
  ('hyacinth',         '风信子', 13),
  ('iris',             '鸢尾',   14),
  ('calla_lily',       '马蹄莲', 15),
  ('camellia',         '山茶',   16),
  ('gardenia',         '栀子',   17),
  ('jasmine',          '茉莉',   18),
  ('peach_blossom',    '桃花',   19),
  ('plum_blossom',     '梅花',   20),
  ('osmanthus',        '桂花',   21),
  ('kapok',            '木棉',   22),
  ('poppy',            '虞美人', 23),
  ('cosmos',           '波斯菊', 24),
  ('dahlia',           '大丽花', 25),
  ('pansy',            '三色堇', 26),
  ('forget_me_not',    '勿忘我', 27),
  ('baby_breath',      '满天星', 28),
  ('hibiscus',         '木槿',   29),
  ('violet',           '紫罗兰', 30)
ON CONFLICT (species_key) DO NOTHING;
