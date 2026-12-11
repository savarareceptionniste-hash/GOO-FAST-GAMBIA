alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_action_check;
alter table public.admin_audit_logs add constraint admin_audit_logs_action_check check(action in ('approval_status_changed','driver_document_reviewed'));
alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_entity_type_check;
alter table public.admin_audit_logs add constraint admin_audit_logs_entity_type_check check(entity_type in ('driver_profile','vehicle','driver_document'));
create or replace function public.admin_set_document_review(p_document_id uuid,p_new_status text,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_previous jsonb; v_new jsonb; v_log_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not (select private.is_admin()) then raise exception 'Administrator role required' using errcode='42501'; end if;
 if p_new_status not in ('approved','rejected') then raise exception 'Unsupported document status' using errcode='22023'; end if;
 select to_jsonb(d) into v_previous from public.driver_documents d where d.id=p_document_id for update;
 if v_previous is null then raise exception 'Driver document not found' using errcode='P0002'; end if;
 update public.driver_documents set review_status=p_new_status,reviewed_by=v_actor,reviewed_at=now() where id=p_document_id returning to_jsonb(public.driver_documents.*) into v_new;
 insert into public.admin_audit_logs(actor_user_id,action,entity_type,entity_id,previous_data,new_data,reason) values(v_actor,'driver_document_reviewed','driver_document',p_document_id,v_previous,v_new,nullif(trim(coalesce(p_reason,'')),'')) returning id into v_log_id;
 return jsonb_build_object('document_id',p_document_id,'new_data',v_new,'audit_log_id',v_log_id);
end;$function$;
revoke all on function public.admin_set_document_review(uuid,text,text) from public,anon;
grant execute on function public.admin_set_document_review(uuid,text,text) to authenticated;
