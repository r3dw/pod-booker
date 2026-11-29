-- Each pod gets its own photo (Nov 29). Until now Pods 206, 207 and 215 reused Pod 216's.
-- Files: public/spaces/pod-206.jpg, pod-207.jpg, pod-215.jpg, pod-216.jpg (600×800).
update public.spaces set photo_url = '/spaces/pod-206.jpg' where name = 'Pod 206';
update public.spaces set photo_url = '/spaces/pod-207.jpg' where name = 'Pod 207';
update public.spaces set photo_url = '/spaces/pod-215.jpg' where name = 'Pod 215';
update public.spaces set photo_url = '/spaces/pod-216.jpg' where name = 'Pod 216';
