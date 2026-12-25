// 应用列表（应用商店网格）

export type AppItem = {
  name: string
  /** 图标（emoji，随列表直接渲染，避免为每个应用单独维护图片资源） */
  icon: string
  /** 简介：搜索结果之外也用来说明这个工具能干什么，搜索时会一起匹配 */
  desc: string
  /** 页面路径（相对 pages/app） */
  path: string
  /** 页面参数（不含 ?），如 'id=distance'；无参数留空字符串 */
  query: string
}

export const appList: AppItem[] = [
  { name: '人民币大写', icon: '💴', desc: '金额转中文大写，报销写支票用', path: 'rmb-converter/index', query: '' },
  { name: 'BMI 计算', icon: '⚖️', desc: '按身高体重算身体质量指数与胖瘦等级', path: 'bmi/index', query: '' },
  { name: '2027 放假', icon: '🗓️', desc: '2027 年节假日与调休安排日历', path: 'holiday2027/index', query: '' },
  { name: '模糊昵称', icon: '✨', desc: '给名字加特殊符号，生成看不出原名的昵称', path: 'fuzzy-nickname/index', query: '' },
  { name: '个税计算', icon: '💼', desc: '工资个税与税后到手收入，含专项扣除', path: 'income-tax/index', query: '' },
  { name: '房贷计算', icon: '🏠', desc: '等额本息 / 等额本金月供、总利息对比', path: 'mortgage/index', query: '' },
  { name: '复利计算', icon: '📈', desc: '本金按复利滚动的收益与增长曲线', path: 'compound-interest/index', query: '' },
  { name: '天干地支', icon: '🀄', desc: '查出生年份的干支与生肖', path: 'ganzhi/index', query: '' },
  { name: '历史朝代', icon: '🏛️', desc: '中国历史朝代起止年份与顺序速查', path: 'dynasties/index', query: '' },
  { name: '安全期', icon: '🌸', desc: '按月经周期推算排卵期、易孕期与安全期', path: 'safe-period/index', query: '' },
  { name: '预产期', icon: '🤰', desc: '按末次月经推算预产期、孕周与星座', path: 'due-date/index', query: '' },
  { name: '存款利率', icon: '💹', desc: '定期存款到期利息与本息合计', path: 'rate-calc/index', query: '' },
  { name: '退休年龄', icon: '🕰️', desc: '渐进式延迟退休后的退休年月', path: 'retirement-age/index', query: '' },
  { name: '退休金估算', icon: '🧾', desc: '基础养老金 + 个人账户，估算每月退休金', path: 'pension/index', query: '' },
  { name: '血型遗传', icon: '🩸', desc: '父母血型推算孩子可能的血型概率', path: 'blood-type/index', query: '' },
  { name: '车牌归属地', icon: '🚗', desc: '车牌号段查省份城市，支持新能源绿牌', path: 'plate-city/index', query: '' },
  { name: '身份证解析', icon: '🪪', desc: '身份证号查省份、生日、性别与校验位', path: 'id-card/index', query: '' },
  { name: '抽奖转盘', icon: '🎰', desc: '自定义奖项与权重的转盘，中奖记录留档', path: 'lucky-wheel/index', query: '' },
  { name: '基础代谢', icon: '🔥', desc: 'BMR 与不同运动量的每日热量消耗', path: 'bmr/index', query: '' },
  { name: '时薪计算', icon: '⏱️', desc: '月薪换算时薪、日薪，可保存历史对比', path: 'hourly/index', query: '' },
  { name: '二维码生成', icon: '🔳', desc: '文本、网址、WiFi 生成二维码（QR），可调纠错等级', path: 'qrcode/index', query: '' },
  { name: '长度换算', icon: '📏', desc: '米、千米、英里、尺、寸等长度单位换算', path: 'convert/index', query: 'id=distance' },
  { name: '面积换算', icon: '📐', desc: '平方米、公顷、亩、平方英尺等面积换算', path: 'convert/index', query: 'id=area' },
  { name: '容量换算', icon: '🥛', desc: '升、毫升、加仑、品脱等容量换算', path: 'convert/index', query: 'id=volume' },
  { name: '重量换算', icon: '🏋️', desc: '千克、克、斤、磅、盎司等重量换算', path: 'convert/index', query: 'id=weight' },
  { name: '温度换算', icon: '🌡️', desc: '摄氏、华氏、开尔文温度互转', path: 'convert/index', query: 'id=temperature' },
  { name: '热量换算', icon: '🔥', desc: '千焦、千卡（大卡、卡路里）与食物热量换算', path: 'convert/index', query: 'id=energy' },
  { name: '压力换算', icon: '⚙️', desc: '帕、千帕、巴、大气压、psi 换算', path: 'convert/index', query: 'id=pressure' },
  { name: '速度换算', icon: '🏎️', desc: '米每秒、千米每小时、英里每小时、节', path: 'convert/index', query: 'id=speed' },
  { name: '世界时间', icon: '🌍', desc: '多城市时区对照，看各地当前时间', path: 'world-time/index', query: '' },
  { name: '罗马数字', icon: '🔢', desc: '1-3999 与 I-MMMCMXCIX 双向转换，附速查表', path: 'roman-numeral/index', query: '' },
  { name: '生肖年龄', icon: '🎋', desc: '年份查生肖、干支与虚岁周岁，近百年生肖年份列表', path: 'zodiac-age/index', query: '' },
  { name: '保质期计算', icon: '🥫', desc: '生产日期加保质期算到期日、剩余天数与已过进度', path: 'shelf-life/index', query: '' },
  { name: '常用编码', icon: '🔐', desc: 'Base64、URL、Unicode、十六进制、二进制互相转换', path: 'codec/index', query: '' },
  { name: '摩斯码', icon: '📡', desc: '文字与摩斯码双向转换，按时序播放，附速查表', path: 'morse/index', query: '' },
  { name: '图片分割', icon: '✂️', desc: '把一张图切成 2 / 3 / 4 / 6 / 9 块九宫格小图', path: 'image-split/index', query: '' },
  { name: '大模型显存', icon: '🧠', desc: '按参数量、精度与上下文估算推理 / 训练显存占用', path: 'vram/index', query: '' },
  { name: '月相日历', icon: '🌙', desc: '查每月新月、满月日期与当天月相盈亏', path: 'moon-phase/index', query: '' },
  { name: '亲戚称呼', icon: '👪', desc: '一步步选关系查称谓，也能输入称谓反查关系链', path: 'relationship/index', query: '' },
  { name: '计时器', icon: '⏲️', desc: '正计时秒表，可暂停、分段记时并保存历史', path: 'timer/index', query: '' },
  { name: '带宽时延积', icon: '📶', desc: '带宽 × RTT 算 BDP，给出 TCP 窗口下限建议', path: 'bdp-calc/index', query: '' },
  { name: 'NVR 存储', icon: '📹', desc: '按路数、码率、天数估算监控录像容量与硬盘块数', path: 'nvr-calc/index', query: '' },
  { name: 'RAID 容量', icon: '💽', desc: 'RAID0/1/5/6/10/50/60 可用容量、冗余与容错', path: 'raid-calc/index', query: '' },
  { name: '时间转换', icon: '🕰️', desc: '时间戳、日期与 GPS/北斗周秒、儒略日互转', path: 'time-convert/index', query: '' },
  { name: '景深计算器', icon: '📷', desc: '按画幅、焦距、光圈与对焦距离算超焦距、前后景深与总景深', path: 'depth-of-field/index', query: '' },
  { name: 'GPA 计算器', icon: '🎓', desc: '按学分与成绩算 GPA、加权与算术平均分，支持 4.0 / 5.0 制', path: 'gpa-calc/index', query: '' }
]
