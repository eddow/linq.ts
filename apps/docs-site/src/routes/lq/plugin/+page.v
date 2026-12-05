module lq_plugin_page

@[get]
pub fn ping(req SwelteRequest) string {
	_ = req
	return 'ok'
}
