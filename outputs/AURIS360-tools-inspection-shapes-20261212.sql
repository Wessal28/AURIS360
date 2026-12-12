-- READ ONLY. Fixed structural/code buckets only; no IDs, item labels, notes or free text.
with source as(select checklist_results from public.tool_inspections),items as(
 select item from source cross join lateral jsonb_array_elements(
  case when jsonb_typeof(checklist_results)='array' then checklist_results else '[]'::jsonb end) item
),types as(
 select category,(select count(*) from items where coalesce(jsonb_typeof(item),'null')=category) amount
 from(values('object'),('string'),('array'),('number'),('boolean'),('null')) fixed(category)
),result_buckets as(
 select case
  when not(item?'result') then 'missing_result_key'
  when item->'result'='null'::jsonb then 'json_null'
  when jsonb_typeof(item->'result') is distinct from 'string' then 'nonstring_result'
  when btrim(item->>'result')='' then 'blank'
  when lower(btrim(item->>'result')) in('ok','pass','passed','fail','failed','na','n/a','not_applicable','not applicable','not_checked','not checked','unchecked','pending')
   then lower(btrim(item->>'result'))
  else 'other_string'
 end category,count(*) amount
 from items where jsonb_typeof(item)='object' group by 1
),known_keys as(
 select key,(select count(*) from items where jsonb_typeof(item)='object' and item?key) amount
 from(values('item'),('check_item'),('label'),('name'),('result'),('status'),('answer'),('value'),('ok'),('pass'),('fail'),('checked'),('note'),('notes')) fixed(key)
)
select jsonb_build_object(
 'checklist_row_types',jsonb_build_object('sql_null',(select count(*) from source where checklist_results is null),
  'json_null',(select count(*) from source where jsonb_typeof(checklist_results)='null'),
  'array',(select count(*) from source where jsonb_typeof(checklist_results)='array'),
  'other',(select count(*) from source where jsonb_typeof(checklist_results) not in('array','null'))),
 'array_item_types',(select jsonb_object_agg(category,amount) from types),
 'object_result_buckets',coalesce((select jsonb_object_agg(category,amount) from result_buckets),'{}'::jsonb),
 'fixed_key_presence',(select jsonb_object_agg(key,amount) from known_keys)
) as tools_inspection_shape_classification;
